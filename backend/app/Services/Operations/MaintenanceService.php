<?php

namespace App\Services\Operations;

use App\Models\MaintenanceRequest;
use App\Models\Room;
use App\Models\User;
use App\Services\Notifications\Notifier;
use App\Services\Rooms\RoomStatusService;
use App\Support\ActivityLogger;
use App\Support\AuditLogger;
use App\Support\RoomStatus;
use App\Support\TaskStatus as T;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Maintenance requests.
 *
 *  blocks_room=true → the room goes to Maintenance (immediately, or at
 *  check-out if a guest is in-house) and is excluded from availability
 *  until the request is *verified*. Verification sends the room to
 *  Needs Cleaning with a housekeeping task — repaired rooms are always
 *  cleaned and inspected before they return to sale.
 */
class MaintenanceService
{
    public function __construct(
        private readonly RoomStatusService $rooms,
        private readonly HousekeepingService $housekeeping,
    ) {
    }

    public function create(array $data, User $user): MaintenanceRequest
    {
        return DB::transaction(function () use ($data, $user) {
            $room = ! empty($data['room_id']) ? Room::query()->lockForUpdate()->findOrFail($data['room_id']) : null;
            if (! $room && empty($data['location'])) {
                throw ValidationException::withMessages(['room_id' => ['Select a room or describe the location.']]);
            }

            $request = MaintenanceRequest::create([
                'reference' => $this->newReference(),
                'room_id' => $room?->id,
                'location' => $data['location'] ?? null,
                'title' => $data['title'],
                'description' => $data['description'] ?? null,
                'category' => $data['category'] ?? 'general',
                'priority' => $data['priority'] ?? 'normal',
                'status' => T::MT_OPEN,
                'blocks_room' => $room ? (bool) ($data['blocks_room'] ?? false) : false,
                'reported_by' => $user->id,
                'housekeeping_task_id' => $data['housekeeping_task_id'] ?? null,
            ]);

            if ($room && $request->blocks_room && $room->status !== RoomStatus::OCCUPIED && $room->status !== RoomStatus::MAINTENANCE) {
                $this->rooms->transition($room, RoomStatus::MAINTENANCE, $request->reference.': '.$request->title, $user->id);
            }

            if (! empty($data['assigned_to'])) {
                $this->assign($request, (int) $data['assigned_to'], $user);
            }

            ActivityLogger::log('maintenance.request_created', $user, $request, ['reference' => $request->reference, 'room' => $room?->number]);
            Notifier::toPermission(
                ['maintenance.manage', 'maintenance.execute'],
                'maintenance.created',
                ($request->priority === 'urgent' ? 'URGENT · ' : '').'Maintenance '.$request->reference,
                ($room ? 'Room '.$room->number : $request->location).' · '.$request->title,
                in_array($request->priority, ['urgent', 'high'], true) ? 'danger' : 'info',
                ['maintenance_id' => $request->id],
                '/maintenance',
                $user->id,
            );
            Notifier::operations('maintenance', 'created', [$request->id]);

            return $request->fresh(['room', 'reporter', 'assignee']);
        });
    }

    public function assign(MaintenanceRequest $request, int $userId, User $by): MaintenanceRequest
    {
        $this->assertStatus($request, [T::MT_OPEN, T::MT_ASSIGNED]);
        $tech = User::query()->where('is_active', true)->findOrFail($userId);
        if (! $tech->can('maintenance.execute')) {
            throw ValidationException::withMessages(['assigned_to' => ["{$tech->name} is not a maintenance technician."]]);
        }

        $request->forceFill(['assigned_to' => $tech->id, 'assigned_at' => now(), 'status' => T::MT_ASSIGNED])->save();
        ActivityLogger::log('maintenance.assigned', $by, $request, ['reference' => $request->reference, 'technician' => $tech->name]);
        Notifier::toUser($tech, 'maintenance.assigned', 'Assigned: '.$request->reference, $request->title, 'info', ['maintenance_id' => $request->id], '/maintenance');
        Notifier::operations('maintenance', 'assigned', [$request->id]);

        return $request->fresh(['room', 'reporter', 'assignee']);
    }

    public function start(MaintenanceRequest $request, User $user): MaintenanceRequest
    {
        if ($request->status === T::MT_OPEN) {
            $request->forceFill(['assigned_to' => $user->id, 'assigned_at' => now(), 'status' => T::MT_ASSIGNED]);
        }
        $this->assertStatus($request, [T::MT_ASSIGNED]);
        $request->forceFill(['status' => T::MT_IN_PROGRESS, 'started_at' => now()])->save();
        ActivityLogger::log('maintenance.started', $user, $request, ['reference' => $request->reference]);
        Notifier::operations('maintenance', 'started', [$request->id]);

        return $request->fresh(['room', 'reporter', 'assignee']);
    }

    public function complete(MaintenanceRequest $request, array $data, User $user): MaintenanceRequest
    {
        $this->assertStatus($request, [T::MT_IN_PROGRESS]);
        $before = $request->only(['status', 'parts_cost', 'labor_cost']);
        $request->forceFill([
            'status' => T::MT_COMPLETED,
            'completed_at' => now(),
            'resolution_notes' => $data['resolution_notes'],
            'parts_cost' => $data['parts_cost'] ?? 0,
            'labor_cost' => $data['labor_cost'] ?? 0,
        ])->save();

        AuditLogger::record('maintenance_requests', $request->id, 'complete', $before, $request->only(array_keys($before)), $data['resolution_notes'], $user);
        ActivityLogger::log('maintenance.completed', $user, $request, ['reference' => $request->reference, 'cost' => $request->totalCost()]);
        Notifier::toPermission('maintenance.manage', 'maintenance.verify_due', $request->reference.' awaiting verification', $request->title.' · completed by '.$user->name, 'info', ['maintenance_id' => $request->id], '/maintenance', $user->id);
        Notifier::operations('maintenance', 'completed', [$request->id]);

        return $request->fresh(['room', 'reporter', 'assignee']);
    }

    /** Inspection of the repair. Rejecting sends it back to the technician. */
    public function verify(MaintenanceRequest $request, bool $approved, ?string $notes, User $user): MaintenanceRequest
    {
        return DB::transaction(function () use ($request, $approved, $notes, $user) {
            $request = MaintenanceRequest::query()->lockForUpdate()->findOrFail($request->id);
            $this->assertStatus($request, [T::MT_COMPLETED]);

            if (! $approved) {
                $request->forceFill([
                    'status' => T::MT_IN_PROGRESS,
                    'completed_at' => null,
                    'resolution_notes' => trim($request->resolution_notes."\nRejected at verification: ".($notes ?? '')),
                ])->save();
                Notifier::toUser($request->assignee, 'maintenance.rejected', $request->reference.' needs more work', $notes, 'warning', ['maintenance_id' => $request->id], '/maintenance');
                Notifier::operations('maintenance', 'rejected', [$request->id]);

                return $request->fresh(['room', 'reporter', 'assignee']);
            }

            $request->forceFill(['status' => T::MT_VERIFIED, 'verified_at' => now(), 'verified_by' => $user->id])->save();
            $this->returnRoomToService($request, $user);

            ActivityLogger::log('maintenance.verified', $user, $request, ['reference' => $request->reference]);
            Notifier::operations('maintenance', 'verified', [$request->id]);

            return $request->fresh(['room', 'reporter', 'assignee', 'verifier']);
        });
    }

    public function cancel(MaintenanceRequest $request, string $reason, User $user): MaintenanceRequest
    {
        return DB::transaction(function () use ($request, $reason, $user) {
            $this->assertStatus($request, [T::MT_OPEN, T::MT_ASSIGNED, T::MT_IN_PROGRESS]);
            $request->forceFill([
                'status' => T::MT_CANCELLED,
                'resolution_notes' => trim(($request->resolution_notes ?? '')."\nCancelled: ".$reason),
            ])->save();

            // Nothing was done to the room, so it goes straight back to sale.
            $room = $request->room;
            if ($room && $request->blocks_room && $room->status === RoomStatus::MAINTENANCE && ! $this->otherBlocking($request)) {
                $this->rooms->transition($room, RoomStatus::AVAILABLE, $request->reference.' cancelled', $user->id);
            }

            ActivityLogger::log('maintenance.cancelled', $user, $request, ['reference' => $request->reference, 'reason' => $reason]);
            Notifier::operations('maintenance', 'cancelled', [$request->id]);

            return $request->fresh(['room', 'reporter', 'assignee']);
        });
    }

    private function returnRoomToService(MaintenanceRequest $request, User $user): void
    {
        $room = $request->room;
        if (! $room || ! $request->blocks_room || $this->otherBlocking($request)) {
            return;
        }

        if ($room->status === RoomStatus::MAINTENANCE) {
            $this->rooms->transition($room, RoomStatus::NEEDS_CLEANING, 'Repair verified ('.$request->reference.') — clean before sale', $user->id);
            try {
                $this->housekeeping->create([
                    'room_id' => $room->id,
                    'type' => 'deep_clean',
                    'notes' => 'Post-maintenance clean after '.$request->reference.': '.$request->title,
                ], $user);
            } catch (ValidationException) {
                // A deep-clean task is already open for this room.
            }
        }
    }

    private function otherBlocking(MaintenanceRequest $request): bool
    {
        return MaintenanceRequest::query()
            ->where('room_id', $request->room_id)
            ->where('id', '!=', $request->id)
            ->where('blocks_room', true)
            ->whereIn('status', T::MT_ACTIVE)
            ->exists();
    }

    private function assertStatus(MaintenanceRequest $request, array $allowed): void
    {
        if (! in_array($request->status, $allowed, true)) {
            throw ValidationException::withMessages(['status' => ['Request is '.str_replace('_', ' ', $request->status).'; this action is not available.']]);
        }
    }

    private function newReference(): string
    {
        do {
            $ref = 'MT-'.now()->format('ymd').'-'.strtoupper(Str::random(3));
        } while (MaintenanceRequest::withTrashed()->where('reference', $ref)->exists());

        return $ref;
    }
}
