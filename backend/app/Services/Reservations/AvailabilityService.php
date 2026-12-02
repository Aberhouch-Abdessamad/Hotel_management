<?php

namespace App\Services\Reservations;

use App\Models\MaintenanceRequest;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\RoomType;
use App\Services\Pricing\PricingService;
use App\Support\RoomStatus;
use App\Support\TaskStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Inventory truth: which rooms can be sold for a stay.
 *
 * A room is sellable for [check_in, check_out) when it is active, not in
 * Maintenance, has no unresolved room-blocking maintenance request, and no
 * blocking reservation_rooms row overlaps the half-open interval
 * (existing.check_in < new.check_out AND existing.check_out > new.check_in).
 */
class AvailabilityService
{
    public function __construct(private readonly PricingService $pricing)
    {
    }

    /** @return list<int> room ids that already hold an overlapping blocking stay */
    public function conflictingRoomIds(iterable $roomIds, CarbonImmutable $in, CarbonImmutable $out, ?int $excludeReservationId = null): array
    {
        return ReservationRoom::query()
            ->whereIn('room_id', collect($roomIds)->all())
            ->where('is_blocking', true)
            ->where('check_in_date', '<', $out->toDateString())
            ->where('check_out_date', '>', $in->toDateString())
            ->when($excludeReservationId, fn ($q) => $q->where('reservation_id', '!=', $excludeReservationId))
            ->pluck('room_id')
            ->unique()
            ->values()
            ->all();
    }

    /** @return list<int> rooms held out of inventory by unresolved maintenance */
    public function maintenanceBlockedRoomIds(?iterable $roomIds = null): array
    {
        return MaintenanceRequest::query()
            ->where('blocks_room', true)
            ->whereIn('status', TaskStatus::MT_ACTIVE)
            ->whereNotNull('room_id')
            ->when($roomIds !== null, fn ($q) => $q->whereIn('room_id', collect($roomIds)->all()))
            ->pluck('room_id')
            ->unique()
            ->values()
            ->all();
    }

    /**
     * Validate that every given room can be sold for the stay. Callers must
     * hold row locks on the rooms (lockForUpdate) inside a transaction so
     * this check and the subsequent insert are atomic.
     *
     * @param  Collection<int, Room>  $rooms
     * @throws ValidationException
     */
    public function assertBookable(Collection $rooms, CarbonImmutable $in, CarbonImmutable $out, ?int $excludeReservationId = null): void
    {
        $errors = [];

        foreach ($rooms as $room) {
            if (! $room->is_active || $room->trashed()) {
                $errors[] = "Room {$room->number} is not in active inventory.";
            } elseif ($room->status === RoomStatus::MAINTENANCE) {
                $errors[] = "Room {$room->number} is under maintenance and cannot be reserved.";
            }
        }

        foreach ($this->maintenanceBlockedRoomIds($rooms->pluck('id')) as $id) {
            $number = $rooms->firstWhere('id', $id)?->number;
            $errors[] = "Room {$number} has an unresolved maintenance request blocking sales.";
        }

        foreach ($this->conflictingRoomIds($rooms->pluck('id'), $in, $out, $excludeReservationId) as $id) {
            $number = $rooms->firstWhere('id', $id)?->number;
            $errors[] = "Room {$number} is already booked for part of {$in->format('M j')} – {$out->format('M j')}.";
        }

        if ($errors) {
            throw ValidationException::withMessages(['rooms' => array_values(array_unique($errors))]);
        }
    }

    /**
     * Availability search grouped by room type, each with a live quote.
     *
     * @return array<int, array<string, mixed>>
     */
    public function search(CarbonImmutable $in, CarbonImmutable $out, ?int $roomTypeId = null, int $guests = 1, ?int $excludeReservationId = null): array
    {
        $rooms = Room::query()
            ->with('roomType')
            ->where('is_active', true)
            ->where('status', '!=', RoomStatus::MAINTENANCE)
            ->when($roomTypeId, fn ($q) => $q->where('room_type_id', $roomTypeId))
            ->whereHas('roomType', fn ($q) => $q->where('is_active', true))
            ->orderBy('number')
            ->get();

        $blocked = array_flip(array_merge(
            $this->conflictingRoomIds($rooms->pluck('id'), $in, $out, $excludeReservationId),
            $this->maintenanceBlockedRoomIds($rooms->pluck('id')),
        ));

        $free = $rooms->reject(fn (Room $r) => isset($blocked[$r->id]));

        return $free->groupBy('room_type_id')
            ->map(function (Collection $group) use ($in, $out, $guests) {
                /** @var RoomType $type */
                $type = $group->first()->roomType;
                $nightly = $this->pricing->nightlyRates($type, $in, $out);
                $subtotal = round(array_sum(array_column($nightly, 'rate')), 2);

                return [
                    'room_type' => [
                        'id' => $type->id,
                        'name' => $type->name,
                        'base_price' => (float) $type->base_price,
                        'max_occupancy' => $type->max_occupancy,
                        'color_hex' => $type->color_hex,
                        'bed_configuration' => $type->bed_configuration,
                    ],
                    'fits_party' => $type->max_occupancy >= $guests,
                    'available_count' => $group->count(),
                    'rooms' => $group->map(fn (Room $r) => [
                        'id' => $r->id,
                        'number' => $r->number,
                        'floor' => $r->floor,
                        'status' => $r->status,
                    ])->values(),
                    'nightly_rates' => $nightly,
                    'stay_subtotal' => $subtotal,
                    'average_rate' => count($nightly) ? round($subtotal / count($nightly), 2) : 0,
                ];
            })
            ->sortBy(fn ($row) => $row['room_type']['base_price'])
            ->values()
            ->all();
    }
}
