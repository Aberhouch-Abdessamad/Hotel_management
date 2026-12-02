<?php

namespace App\Services\Operations;

use App\Models\HousekeepingTask;
use App\Models\MaintenanceRequest;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\User;
use App\Services\Notifications\Notifier;
use App\Services\Rooms\RoomStatusService;
use App\Support\ActivityLogger;
use App\Support\HotelSettings;
use App\Support\RoomStatus;
use App\Support\TaskStatus as T;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Task-based housekeeping.
 *
 * Room lifecycle coupling (the rule that matters):
 *   start      → room Needs Cleaning ⟶ Cleaning
 *   complete   → if no inspection required: Cleaning ⟶ Available
 *   inspect ✓  → Cleaning ⟶ Available   (never earlier)
 *   inspect ✗  → task back to Assigned, room ⟶ Needs Cleaning
 * Stay-over / turndown tasks on occupied rooms never touch room status.
 */
class HousekeepingService
{
    public function __construct(private readonly RoomStatusService $rooms)
    {
    }

    public function create(array $data, ?User $user): HousekeepingTask
    {
        return DB::transaction(function () use ($data, $user) {
            $room = Room::query()->lockForUpdate()->findOrFail($data['room_id']);
            $type = $data['type'] ?? 'checkout_clean';

            $duplicate = HousekeepingTask::query()
                ->where('room_id', $room->id)
                ->where('type', $type)
                ->whereIn('status', T::HK_OPEN)
                ->first();
            if ($duplicate) {
                throw ValidationException::withMessages(['room_id' => ["Room {$room->number} already has an open ".str_replace('_', ' ', $type).' task (#'.$duplicate->id.').']]);
            }

            $task = HousekeepingTask::create([
                'room_id' => $room->id,
                'reservation_id' => $data['reservation_id'] ?? null,
                'type' => $type,
                'priority' => $data['priority'] ?? $this->suggestPriority($room),
                'status' => T::HK_PENDING,
                'requires_inspection' => $data['requires_inspection'] ?? (bool) HotelSettings::get('require_inspection'),
                'scheduled_for' => $data['scheduled_for'] ?? today()->toDateString(),
                'notes' => $data['notes'] ?? null,
                'created_by' => $user?->id,
            ]);

            if (! empty($data['assigned_to'])) {
                $task = $this->assign($task, (int) $data['assigned_to'], $user);
            } else {
                Notifier::toPermission('housekeeping.manage', 'housekeeping.task_created', "Room {$room->number} needs ".str_replace('_', ' ', $type), 'Unassigned · priority '.$task->priority, $task->priority === 'urgent' ? 'warning' : 'info', ['task_id' => $task->id], '/housekeeping', $user?->id);
            }

            ActivityLogger::log('housekeeping.task_created', $user, $task, ['room' => $room->number, 'type' => $type]);
            Notifier::operations('housekeeping', 'created', [$task->id]);

            return $task;
        });
    }

    /** Arrival today in the same room ⇒ the turnover is urgent. */
    public function suggestPriority(Room $room): string
    {
        $arrivingToday = ReservationRoom::query()
            ->where('room_id', $room->id)
            ->where('is_blocking', true)
            ->whereDate('check_in_date', today())
            ->whereHas('reservation', fn ($q) => $q->whereIn('status', ['pending', 'confirmed']))
            ->exists();

        return $arrivingToday ? 'urgent' : 'normal';
    }

    public function assign(HousekeepingTask $task, int $userId, ?User $by): HousekeepingTask
    {
        $assignee = User::query()->where('is_active', true)->findOrFail($userId);
        if (! $assignee->can('housekeeping.execute') && ! $assignee->can('housekeeping.manage')) {
            throw ValidationException::withMessages(['assigned_to' => ["{$assignee->name} is not on the housekeeping team."]]);
        }
        $this->assertStatus($task, [T::HK_PENDING, T::HK_ASSIGNED]);

        $task->forceFill(['assigned_to' => $assignee->id, 'assigned_at' => now(), 'status' => T::HK_ASSIGNED])->save();

        ActivityLogger::log('housekeeping.task_assigned', $by, $task, ['room' => $task->room->number, 'assignee' => $assignee->name]);
        Notifier::toUser($assignee, 'housekeeping.assigned', 'New task: room '.$task->room->number, ucfirst(str_replace('_', ' ', $task->type)).' · '.$task->priority.' priority', $task->priority === 'urgent' ? 'warning' : 'info', ['task_id' => $task->id], '/housekeeping');
        Notifier::operations('housekeeping', 'assigned', [$task->id]);

        return $task->fresh(['room.roomType', 'assignee']);
    }

    public function start(HousekeepingTask $task, User $user): HousekeepingTask
    {
        return DB::transaction(function () use ($task, $user) {
            $task = HousekeepingTask::query()->lockForUpdate()->findOrFail($task->id);
            if ($task->status === T::HK_PENDING) {
                // Self-assignment when a housekeeper picks up an open task.
                $task->forceFill(['assigned_to' => $user->id, 'assigned_at' => now(), 'status' => T::HK_ASSIGNED]);
            }
            $this->assertStatus($task, [T::HK_ASSIGNED]);

            $task->forceFill(['status' => T::HK_IN_PROGRESS, 'started_at' => now()])->save();

            $room = $task->room;
            if ($room->status === RoomStatus::NEEDS_CLEANING) {
                $this->rooms->transition($room, RoomStatus::CLEANING, 'Housekeeping task #'.$task->id.' started', $user->id);
            }

            ActivityLogger::log('housekeeping.task_started', $user, $task, ['room' => $room->number]);
            Notifier::operations('housekeeping', 'started', [$task->id]);

            return $task->fresh(['room.roomType', 'assignee']);
        });
    }

    public function complete(HousekeepingTask $task, ?string $notes, User $user): HousekeepingTask
    {
        return DB::transaction(function () use ($task, $notes, $user) {
            $task = HousekeepingTask::query()->lockForUpdate()->findOrFail($task->id);
            $this->assertStatus($task, [T::HK_IN_PROGRESS]);

            $task->forceFill([
                'status' => T::HK_COMPLETED,
                'completed_at' => now(),
                'notes' => trim(($task->notes ? $task->notes."\n" : '').($notes ?? '')) ?: $task->notes,
            ])->save();

            if (! $task->requires_inspection) {
                $this->releaseRoom($task, $user, 'Cleaned (no inspection required)');
            } else {
                Notifier::toPermission('housekeeping.manage', 'housekeeping.inspection_due', 'Room '.$task->room->number.' ready for inspection', 'Cleaned by '.$user->name, 'info', ['task_id' => $task->id], '/housekeeping', $user->id);
            }

            ActivityLogger::log('housekeeping.task_completed', $user, $task, ['room' => $task->room->number]);
            Notifier::operations('housekeeping', 'completed', [$task->id]);

            return $task->fresh(['room.roomType', 'assignee']);
        });
    }

    public function inspect(HousekeepingTask $task, bool $passed, ?string $notes, User $user): HousekeepingTask
    {
        return DB::transaction(function () use ($task, $passed, $notes, $user) {
            $task = HousekeepingTask::query()->lockForUpdate()->findOrFail($task->id);
            $this->assertStatus($task, [T::HK_COMPLETED]);
            $room = $task->room;
            $log = trim(($task->notes ? $task->notes."\n" : '').'Inspection '.($passed ? 'passed' : 'failed').($notes ? ': '.$notes : ''));

            if ($passed) {
                $task->forceFill(['status' => T::HK_INSPECTED, 'inspected_at' => now(), 'inspected_by' => $user->id, 'notes' => $log])->save();
                $this->releaseRoom($task, $user, 'Inspected and approved by '.$user->name);
            } else {
                $task->forceFill([
                    'status' => T::HK_ASSIGNED,
                    'started_at' => null,
                    'completed_at' => null,
                    'inspection_failures' => $task->inspection_failures + 1,
                    'notes' => $log,
                ])->save();
                if ($room->status === RoomStatus::CLEANING) {
                    $this->rooms->transition($room, RoomStatus::NEEDS_CLEANING, 'Failed inspection: '.($notes ?: 'redo required'), $user->id);
                }
                Notifier::toUser($task->assignee, 'housekeeping.reclean', 'Room '.$room->number.' failed inspection', $notes ?: 'Please re-clean.', 'warning', ['task_id' => $task->id], '/housekeeping');
            }

            ActivityLogger::log('housekeeping.task_inspected', $user, $task, ['room' => $room->number, 'passed' => $passed]);
            Notifier::operations('housekeeping', 'inspected', [$task->id]);

            return $task->fresh(['room.roomType', 'assignee', 'inspector']);
        });
    }

    /**
     * Return the room to sale — unless maintenance still holds it.
     */
    private function releaseRoom(HousekeepingTask $task, User $user, string $note): void
    {
        $room = $task->room()->lockForUpdate()->first();
        $room->forceFill(['last_cleaned_at' => now()])->save();

        $blocked = MaintenanceRequest::query()
            ->where('room_id', $room->id)->where('blocks_room', true)
            ->whereIn('status', T::MT_ACTIVE)->exists();

        if ($blocked) {
            if ($room->status !== RoomStatus::MAINTENANCE) {
                $this->rooms->transition($room, RoomStatus::MAINTENANCE, 'Clean, but held by open maintenance request', $user->id);
            }

            return;
        }

        if ($room->status === RoomStatus::NEEDS_CLEANING) {
            $room = $this->rooms->transition($room, RoomStatus::CLEANING, $note, $user->id);
        }
        if ($room->status === RoomStatus::CLEANING) {
            $arrival = ReservationRoom::query()
                ->where('room_id', $room->id)->where('is_blocking', true)
                ->whereDate('check_in_date', today())
                ->whereHas('reservation', fn ($q) => $q->where('status', 'confirmed'))
                ->exists();
            $this->rooms->transition($room, RoomStatus::AVAILABLE, $note, $user->id);
            if ($arrival) {
                $this->rooms->transition($room->fresh(), RoomStatus::RESERVED, 'Ready for today\'s arrival', $user->id);
                Notifier::toPermission('frontdesk.checkin', 'housekeeping.room_ready', 'Room '.$room->number.' is ready', 'Arrival expected today', 'success', ['room_id' => $room->id], '/front-desk');
            }
        }
    }

    private function assertStatus(HousekeepingTask $task, array $allowed): void
    {
        if (! in_array($task->status, $allowed, true)) {
            throw ValidationException::withMessages(['status' => [sprintf(
                'Task is %s; this action requires %s.',
                str_replace('_', ' ', $task->status),
                implode(' or ', array_map(fn ($s) => str_replace('_', ' ', $s), $allowed)),
            )]]);
        }
    }
}
