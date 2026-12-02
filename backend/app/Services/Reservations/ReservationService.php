<?php

namespace App\Services\Reservations;

use App\Models\Discount;
use App\Models\Guest;
use App\Models\Reservation;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\User;
use App\Services\Billing\BillingService;
use App\Services\Notifications\Notifier;
use App\Services\Pricing\PricingService;
use App\Services\Rooms\RoomStatusService;
use App\Support\ActivityLogger;
use App\Support\AuditLogger;
use App\Support\ReservationStatus as Status;
use App\Support\RoomStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Reservation lifecycle: create, modify, move, confirm, cancel, no-show.
 *
 * Concurrency: every write that consumes inventory runs in a transaction
 * that first takes row locks on the affected rooms (ordered by id to avoid
 * deadlocks), then re-checks overlap, then inserts. Two clerks booking the
 * same room at the same instant serialize on that lock; the second sees
 * the first's row and fails validation instead of double-booking.
 */
class ReservationService
{
    public const MAX_NIGHTS = 90;

    public function __construct(
        private readonly AvailabilityService $availability,
        private readonly PricingService $pricing,
        private readonly RoomStatusService $roomStatus,
        private readonly BillingService $billing,
    ) {
    }

    /* ------------------------------------------------------------------ */
    /*  Create                                                              */
    /* ------------------------------------------------------------------ */

    public function create(array $data, ?User $user, bool $allowPastArrival = false): Reservation
    {
        [$in, $out] = $this->parseStay($data['check_in'], $data['check_out'], $allowPastArrival);

        $reservation = DB::transaction(function () use ($data, $user, $in, $out) {
            $guest = $this->resolveGuest($data);
            $rooms = $this->lockRooms($data['room_ids']);
            $this->assertCapacity($rooms, (int) ($data['adults'] ?? 1), (int) ($data['children'] ?? 0));
            $this->availability->assertBookable($rooms, $in, $out);

            $quote = $this->pricing->quote($rooms, $in, $out, $data['discount_code'] ?? null, $data['manual_discount'] ?? null);
            $confirm = (bool) ($data['confirm'] ?? false);

            $reservation = Reservation::create([
                'reference' => $this->newReference(),
                'guest_id' => $guest->id,
                'status' => Status::PENDING,
                'source' => $data['source'] ?? 'direct',
                'check_in_date' => $in->toDateString(),
                'check_out_date' => $out->toDateString(),
                'adults' => (int) ($data['adults'] ?? 1),
                'children' => (int) ($data['children'] ?? 0),
                'special_requests' => $data['special_requests'] ?? null,
                'created_by' => $user?->id,
                ...$this->moneyColumns($quote),
            ]);

            $this->writeRooms($reservation, $quote);
            $this->recordHistory($reservation, null, Status::PENDING, 'Reservation created', $user);

            if ($quote['discount']) {
                Discount::whereKey($quote['discount']['id'])->increment('times_used');
            }

            if ($confirm) {
                $this->applyTransition($reservation, Status::CONFIRMED, 'Confirmed at booking', $user);
            }

            if (! empty($data['deposit']['amount'])) {
                $this->billing->recordDeposit($reservation, $data['deposit'], $user);
            }

            ActivityLogger::log('reservations.created', $user, $reservation, [
                'reference' => $reservation->reference,
                'guest' => $guest->full_name,
                'rooms' => $rooms->pluck('number')->all(),
                'total' => (float) $reservation->total_amount,
            ]);

            Notifier::toPermission(
                'reservations.view',
                'reservation.created',
                'New reservation '.$reservation->reference,
                sprintf('%s · %s → %s · %d room(s)', $guest->full_name, $in->format('M j'), $out->format('M j'), $rooms->count()),
                'info',
                ['reservation_id' => $reservation->id],
                '/reservations?open='.$reservation->id,
                $user?->id,
            );
            Notifier::operations('reservations', 'created', [$reservation->id]);

            return $reservation;
        });

        return $this->fresh($reservation);
    }

    /* ------------------------------------------------------------------ */
    /*  Modify (dates, rooms, party, discount)                              */
    /* ------------------------------------------------------------------ */

    public function update(Reservation $reservation, array $data, ?User $user): Reservation
    {
        $this->assertModifiable($reservation);

        $in = isset($data['check_in']) ? CarbonImmutable::parse($data['check_in'])->startOfDay() : CarbonImmutable::parse($reservation->check_in_date);
        $out = isset($data['check_out']) ? CarbonImmutable::parse($data['check_out'])->startOfDay() : CarbonImmutable::parse($reservation->check_out_date);
        $datesChanged = $in->toDateString() !== $reservation->check_in_date->toDateString()
            || $out->toDateString() !== $reservation->check_out_date->toDateString();

        if ($datesChanged) {
            // Arrival may stay in the past only if it was already in the past.
            $this->parseStay($in->toDateString(), $out->toDateString(), $in->toDateString() === $reservation->check_in_date->toDateString());
        }

        $roomIds = $data['room_ids'] ?? $reservation->rooms()->pluck('room_id')->all();

        $updated = DB::transaction(function () use ($reservation, $data, $user, $in, $out, $roomIds, $datesChanged) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            $this->assertModifiable($reservation);

            $rooms = $this->lockRooms($roomIds);
            $currentRoomIds = $reservation->rooms()->pluck('room_id')->sort()->values()->all();
            $roomsChanged = $rooms->pluck('id')->sort()->values()->all() !== $currentRoomIds;

            $adults = (int) ($data['adults'] ?? $reservation->adults);
            $children = (int) ($data['children'] ?? $reservation->children);
            $this->assertCapacity($rooms, $adults, $children);

            $discountChanged = array_key_exists('discount_code', $data) || array_key_exists('manual_discount', $data);
            $before = $reservation->only(['check_in_date', 'check_out_date', 'subtotal', 'discount_amount', 'tax_amount', 'total_amount']);

            if ($datesChanged || $roomsChanged || $discountChanged) {
                $this->availability->assertBookable($rooms, $in, $out, $reservation->id);

                $quote = $this->pricing->quote(
                    $rooms, $in, $out,
                    $discountChanged ? ($data['discount_code'] ?? null) : $reservation->discount?->code,
                    $discountChanged
                        ? ($data['manual_discount'] ?? null)
                        : ($reservation->discount_id ? null : ($reservation->discount_type ? ['type' => $reservation->discount_type, 'value' => (float) $reservation->discount_value] : null)),
                );

                $reservation->rooms()->delete();
                $this->writeRooms($reservation, $quote);
                $reservation->fill([
                    'check_in_date' => $in->toDateString(),
                    'check_out_date' => $out->toDateString(),
                    ...$this->moneyColumns($quote),
                ]);
            }

            $reservation->fill([
                'adults' => $adults,
                'children' => $children,
                'special_requests' => array_key_exists('special_requests', $data) ? $data['special_requests'] : $reservation->special_requests,
                'source' => $data['source'] ?? $reservation->source,
            ])->save();

            $changes = array_filter([
                $datesChanged ? 'dates' : null,
                $roomsChanged ? 'rooms' : null,
                $discountChanged ? 'discount' : null,
            ]);

            if ($roomsChanged || $datesChanged) {
                $this->syncSameDayHolds($reservation, $currentRoomIds, $user);
            }

            if ($changes) {
                AuditLogger::record('reservations', $reservation->id, 'modify', $before, $reservation->only(array_keys($before)), $data['reason'] ?? 'Reservation modified: '.implode(', ', $changes), $user);
                $this->recordHistory($reservation, $reservation->status, $reservation->status, 'Modified: '.implode(', ', $changes), $user);
                $this->billing->syncDraftFolio($reservation);
            }

            ActivityLogger::log('reservations.modified', $user, $reservation, ['reference' => $reservation->reference, 'changes' => $changes]);
            Notifier::operations('reservations', 'updated', [$reservation->id]);

            return $reservation;
        });

        return $this->fresh($updated);
    }

    /**
     * Timeline drag & drop: move one booked room to another room and/or
     * shift the whole stay to a new arrival date (length preserved).
     * Re-validated under lock exactly like a new booking.
     */
    public function move(Reservation $reservation, int $reservationRoomId, int $targetRoomId, ?string $newCheckIn, ?User $user): Reservation
    {
        $this->assertModifiable($reservation);

        $line = $reservation->rooms()->whereKey($reservationRoomId)->firstOrFail();
        $roomIds = $reservation->rooms()->pluck('room_id')->map(fn ($id) => $id === $line->room_id ? $targetRoomId : $id)->all();

        if (count(array_unique($roomIds)) !== count($roomIds)) {
            throw ValidationException::withMessages(['room_id' => ['This reservation already includes that room.']]);
        }

        $payload = ['room_ids' => $roomIds, 'reason' => 'Moved on booking timeline'];
        if ($newCheckIn) {
            $in = CarbonImmutable::parse($newCheckIn)->startOfDay();
            $payload['check_in'] = $in->toDateString();
            $payload['check_out'] = $in->addDays($reservation->nights())->toDateString();
        }

        return $this->update($reservation, $payload, $user);
    }

    /* ------------------------------------------------------------------ */
    /*  Status transitions                                                  */
    /* ------------------------------------------------------------------ */

    public function confirm(Reservation $reservation, ?User $user, ?string $note = null): Reservation
    {
        return $this->fresh(DB::transaction(function () use ($reservation, $user, $note) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            $rooms = $this->lockRooms($reservation->rooms()->pluck('room_id')->all());
            // Inventory may have changed since a pending hold was taken.
            $this->availability->assertBookable($rooms, CarbonImmutable::parse($reservation->check_in_date), CarbonImmutable::parse($reservation->check_out_date), $reservation->id);
            $this->applyTransition($reservation, Status::CONFIRMED, $note ?? 'Reservation confirmed', $user);
            ActivityLogger::log('reservations.confirmed', $user, $reservation, ['reference' => $reservation->reference]);
            Notifier::operations('reservations', 'confirmed', [$reservation->id]);

            return $reservation;
        }));
    }

    public function cancel(Reservation $reservation, string $reason, ?User $user): Reservation
    {
        return $this->fresh(DB::transaction(function () use ($reservation, $reason, $user) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            $this->applyTransition($reservation, Status::CANCELLED, $reason, $user, [
                'cancelled_at' => now(),
                'cancellation_reason' => $reason,
            ]);
            $this->releaseRooms($reservation, $user);
            $this->billing->cancelDraftFolio($reservation, 'Reservation cancelled: '.$reason, $user);

            ActivityLogger::log('reservations.cancelled', $user, $reservation, ['reference' => $reservation->reference, 'reason' => $reason]);

            $paid = $reservation->netPaid();
            Notifier::toPermission(
                ['reservations.view'],
                'reservation.cancelled',
                'Reservation '.$reservation->reference.' cancelled',
                $reservation->guest->full_name.' · '.$reason.($paid > 0 ? sprintf(' · %.2f held on deposit — review refund in Billing', $paid) : ''),
                'warning',
                ['reservation_id' => $reservation->id],
                '/reservations?open='.$reservation->id,
                $user?->id,
            );
            Notifier::operations('reservations', 'cancelled', [$reservation->id]);

            return $reservation;
        }));
    }

    public function markNoShow(Reservation $reservation, ?User $user, string $note = 'Guest did not arrive'): Reservation
    {
        return $this->fresh(DB::transaction(function () use ($reservation, $user, $note) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            if (CarbonImmutable::parse($reservation->check_in_date)->isFuture()) {
                throw ValidationException::withMessages(['status' => ['A reservation cannot be marked no-show before its arrival date.']]);
            }
            $this->applyTransition($reservation, Status::NO_SHOW, $note, $user);
            $this->releaseRooms($reservation, $user);
            $this->billing->cancelDraftFolio($reservation, 'No-show', $user);
            ActivityLogger::log('reservations.no_show', $user, $reservation, ['reference' => $reservation->reference]);
            Notifier::operations('reservations', 'no_show', [$reservation->id]);

            return $reservation;
        }));
    }

    /**
     * Guarded state change + history row. Callers must already hold the
     * reservation row lock.
     */
    public function applyTransition(Reservation $reservation, string $to, ?string $note, ?User $user, array $extra = []): void
    {
        $from = $reservation->status;
        if (! in_array($to, Status::transitions($from), true)) {
            throw ValidationException::withMessages(['status' => [sprintf(
                'A %s reservation cannot become %s.',
                Status::label($from),
                Status::label($to),
            )]]);
        }

        $attributes = array_merge(['status' => $to], $extra);
        if ($to === Status::CONFIRMED) {
            $attributes['confirmed_at'] = now();
        }

        $reservation->forceFill($attributes)->save();
        $this->recordHistory($reservation, $from, $to, $note, $user);

        // Same-day arrival: hold the physical room for the guest.
        if ($to === Status::CONFIRMED && $reservation->check_in_date->isToday()) {
            foreach ($reservation->rooms()->with('room')->get() as $line) {
                if ($line->room->status === RoomStatus::AVAILABLE) {
                    $this->roomStatus->transition($line->room, RoomStatus::RESERVED, 'Arrival today · '.$reservation->reference, $user?->id);
                }
            }
        }
    }

    /**
     * After a room/date change, keep same-day "Reserved" holds aligned with
     * the reservation: release rooms it no longer uses, hold the new ones.
     */
    private function syncSameDayHolds(Reservation $reservation, array $previousRoomIds, ?User $user): void
    {
        $currentIds = $reservation->rooms()->pluck('room_id')->all();
        $arrivesToday = $reservation->status === Status::CONFIRMED && CarbonImmutable::parse($reservation->check_in_date)->isToday();

        foreach (Room::query()->whereIn('id', array_unique(array_merge($previousRoomIds, $currentIds)))->get() as $room) {
            $used = in_array($room->id, $currentIds, true);
            if ($room->status === RoomStatus::RESERVED && (! $used || ! $arrivesToday)) {
                $heldByOther = ReservationRoom::query()
                    ->where('room_id', $room->id)->where('is_blocking', true)
                    ->where('reservation_id', '!=', $reservation->id)
                    ->whereDate('check_in_date', today())->exists();
                if (! $heldByOther) {
                    $this->roomStatus->transition($room, RoomStatus::AVAILABLE, 'Released by change to '.$reservation->reference, $user?->id);
                }
            } elseif ($used && $arrivesToday && $room->status === RoomStatus::AVAILABLE) {
                $this->roomStatus->transition($room, RoomStatus::RESERVED, 'Arrival today · '.$reservation->reference, $user?->id);
            }
        }
    }

    public function recordHistory(Reservation $reservation, ?string $from, string $to, ?string $note, ?User $user): void
    {
        $reservation->statusHistory()->create([
            'from_status' => $from,
            'to_status' => $to,
            'note' => $note ? Str::limit($note, 495) : null,
            'user_id' => $user?->id,
            'created_at' => now(),
        ]);
    }

    /** Stop holding inventory; return same-day held rooms to Available. */
    public function releaseRooms(Reservation $reservation, ?User $user): void
    {
        $reservation->rooms()->update(['is_blocking' => false]);

        foreach ($reservation->rooms()->with('room')->get() as $line) {
            $room = $line->room;
            if ($room && $room->status === RoomStatus::RESERVED) {
                $stillHeld = ReservationRoom::query()
                    ->where('room_id', $room->id)
                    ->where('is_blocking', true)
                    ->whereDate('check_in_date', today())
                    ->exists();
                if (! $stillHeld) {
                    $this->roomStatus->transition($room, RoomStatus::AVAILABLE, 'Released from '.$reservation->reference, $user?->id);
                }
            }
        }
    }

    /* ------------------------------------------------------------------ */
    /*  Helpers                                                             */
    /* ------------------------------------------------------------------ */

    /** @return array{0:CarbonImmutable,1:CarbonImmutable} */
    public function parseStay(string $checkIn, string $checkOut, bool $allowPastArrival = false): array
    {
        $in = CarbonImmutable::parse($checkIn)->startOfDay();
        $out = CarbonImmutable::parse($checkOut)->startOfDay();

        if (! $allowPastArrival && $in->lt(today())) {
            throw ValidationException::withMessages(['check_in' => ['Arrival date cannot be in the past.']]);
        }
        if ($out->lte($in)) {
            throw ValidationException::withMessages(['check_out' => ['Departure must be at least one night after arrival.']]);
        }
        if ($in->diffInDays($out) > self::MAX_NIGHTS) {
            throw ValidationException::withMessages(['check_out' => ['A single reservation cannot exceed '.self::MAX_NIGHTS.' nights.']]);
        }

        return [$in, $out];
    }

    /** @return Collection<int, Room> */
    public function lockRooms(array $roomIds): Collection
    {
        $ids = collect($roomIds)->map(fn ($id) => (int) $id)->unique()->sort()->values();
        if ($ids->isEmpty()) {
            throw ValidationException::withMessages(['room_ids' => ['Select at least one room.']]);
        }

        $rooms = Room::query()->withTrashed()->with('roomType')->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get();

        if ($rooms->count() !== $ids->count()) {
            throw ValidationException::withMessages(['room_ids' => ['One or more selected rooms do not exist.']]);
        }

        return $rooms;
    }

    private function assertCapacity(Collection $rooms, int $adults, int $children): void
    {
        $capacity = $rooms->sum(fn (Room $r) => $r->roomType->max_occupancy);
        if ($adults < 1) {
            throw ValidationException::withMessages(['adults' => ['At least one adult is required.']]);
        }
        if ($adults + $children > $capacity) {
            throw ValidationException::withMessages(['room_ids' => [sprintf(
                'The selected room(s) sleep %d guests; the party has %d. Add a room or choose a larger type.',
                $capacity,
                $adults + $children,
            )]]);
        }
    }

    private function assertModifiable(Reservation $reservation): void
    {
        if (! in_array($reservation->status, Status::MODIFIABLE, true)) {
            throw ValidationException::withMessages(['status' => [
                'Only pending or confirmed reservations can be modified (this one is '.Status::label($reservation->status).').',
            ]]);
        }
    }

    private function resolveGuest(array $data): Guest
    {
        if (! empty($data['guest_id'])) {
            return Guest::query()->findOrFail($data['guest_id']);
        }

        $g = $data['guest'] ?? [];
        if (empty($g['full_name'])) {
            throw ValidationException::withMessages(['guest_id' => ['Select an existing guest or provide the new guest\'s name.']]);
        }

        // De-duplicate: same email, or same identity document, is the same person.
        $existing = Guest::query()
            ->where(function ($q) use ($g) {
                if (! empty($g['email'])) {
                    $q->orWhere('email', $g['email']);
                }
                if (! empty($g['id_type']) && ! empty($g['id_number'])) {
                    $q->orWhere(fn ($w) => $w->where('id_type', $g['id_type'])->where('id_number', $g['id_number']));
                }
            })
            ->when(empty($g['email']) && empty($g['id_number']), fn ($q) => $q->whereRaw('1 = 0'))
            ->first();

        return $existing ?? Guest::create([
            'full_name' => $g['full_name'],
            'email' => $g['email'] ?? null,
            'phone' => $g['phone'] ?? null,
            'id_type' => $g['id_type'] ?? null,
            'id_number' => $g['id_number'] ?? null,
            'nationality' => $g['nationality'] ?? null,
            'dedup_key' => (string) Str::ulid(),
        ]);
    }

    private function writeRooms(Reservation $reservation, array $quote): void
    {
        foreach ($quote['rooms'] as $line) {
            $reservation->rooms()->create([
                'room_id' => $line['room_id'],
                'room_type_id' => $line['room_type_id'],
                'check_in_date' => $quote['check_in'],
                'check_out_date' => $quote['check_out'],
                'nights' => $line['nights'],
                'nightly_rates' => array_map(fn ($n) => [
                    'date' => $n['date'],
                    'rate' => $n['rate'],
                    'rules' => array_column($n['rules'], 'name'),
                ], $line['nightly_rates']),
                'subtotal' => $line['subtotal'],
                'is_blocking' => true,
            ]);
        }
    }

    private function moneyColumns(array $quote): array
    {
        return [
            'subtotal' => $quote['subtotal'],
            'discount_id' => $quote['discount']['id'] ?? null,
            'discount_type' => $quote['discount_type'],
            'discount_value' => $quote['discount_value'],
            'discount_amount' => $quote['discount_amount'],
            'tax_rate' => $quote['tax_rate'],
            'tax_amount' => $quote['tax_amount'],
            'total_amount' => $quote['total'],
            'deposit_required' => $quote['deposit_required'],
        ];
    }

    private function newReference(): string
    {
        do {
            $ref = 'LX-'.now()->format('ymd').'-'.strtoupper(Str::random(4));
        } while (Reservation::withTrashed()->where('reference', $ref)->exists());

        return $ref;
    }

    public function fresh(Reservation $reservation): Reservation
    {
        return $reservation->fresh([
            'guest', 'rooms.room', 'rooms.roomType', 'statusHistory.user', 'payments', 'invoice', 'discount', 'creator',
        ]);
    }
}
