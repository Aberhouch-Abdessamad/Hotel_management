<?php

namespace App\Services\FrontDesk;

use App\Models\Invoice;
use App\Models\MaintenanceRequest;
use App\Models\Reservation;
use App\Models\ReservationRoom;
use App\Models\User;
use App\Services\Billing\BillingService;
use App\Services\Notifications\Notifier;
use App\Services\Operations\HousekeepingService;
use App\Services\Reservations\ReservationService;
use App\Services\Rooms\RoomStatusService;
use App\Support\ActivityLogger;
use App\Support\Money;
use App\Support\ReservationStatus as Status;
use App\Support\RoomStatus;
use App\Support\TaskStatus;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Reception workflows. Each operation is one transaction spanning the
 * reservation, its rooms, the folio and (on departure) housekeeping, so
 * the hotel can never end up half checked-in.
 */
class FrontDeskService
{
    public function __construct(
        private readonly ReservationService $reservations,
        private readonly RoomStatusService $rooms,
        private readonly BillingService $billing,
        private readonly HousekeepingService $housekeeping,
    ) {
    }

    /* ------------------------------------------------------------------ */
    /*  Check-in                                                            */
    /* ------------------------------------------------------------------ */

    public function checkIn(Reservation $reservation, array $data, User $user): Reservation
    {
        $result = DB::transaction(function () use ($reservation, $data, $user) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);

            if ($reservation->status !== Status::CONFIRMED) {
                throw ValidationException::withMessages(['status' => [
                    $reservation->status === Status::PENDING
                        ? 'Confirm the reservation before checking the guest in.'
                        : 'Only confirmed reservations can be checked in (this one is '.Status::label($reservation->status).').',
                ]]);
            }
            if ($reservation->check_in_date->gt(today())) {
                throw ValidationException::withMessages(['check_in' => ['Arrival is scheduled for '.$reservation->check_in_date->format('M j').'. Modify the reservation to arrive today.']]);
            }
            if ($reservation->check_out_date->lte(today())) {
                throw ValidationException::withMessages(['check_in' => ['This stay has already ended — mark it as no-show or modify the dates.']]);
            }

            // Guest verification: identity document is mandatory at the desk.
            $guest = $reservation->guest;
            $guest->fill(array_filter([
                'full_name' => $data['full_name'] ?? null,
                'email' => $data['email'] ?? null,
                'phone' => $data['phone'] ?? null,
                'nationality' => $data['nationality'] ?? null,
                'id_type' => $data['id_type'] ?? null,
                'id_number' => $data['id_number'] ?? null,
            ], fn ($v) => $v !== null && $v !== ''));
            if (! $guest->id_type || ! $guest->id_number) {
                throw ValidationException::withMessages(['id_number' => ['Record the guest\'s identity document before check-in.']]);
            }
            $guest->save();

            $lines = $reservation->rooms()->get();
            $locked = $this->reservations->lockRooms($lines->pluck('room_id')->all());

            $notReady = $locked->reject(fn ($room) => in_array($room->status, [RoomStatus::AVAILABLE, RoomStatus::RESERVED], true));
            if ($notReady->isNotEmpty()) {
                throw ValidationException::withMessages(['rooms' => $notReady->map(fn ($r) => sprintf(
                    'Room %s is %s — it must be clean and vacant. Reassign the room or wait for housekeeping.',
                    $r->number,
                    RoomStatus::label($r->status),
                ))->values()->all()]);
            }

            foreach ($locked as $room) {
                $this->rooms->transition($room, RoomStatus::OCCUPIED, 'Checked in · '.$reservation->reference, $user->id);
            }

            $this->reservations->applyTransition($reservation, Status::CHECKED_IN, $data['notes'] ?? 'Guest checked in', $user, [
                'checked_in_at' => now(),
            ]);

            $this->billing->openFolio($reservation, $user);

            ActivityLogger::log('frontdesk.check_in', $user, $reservation, [
                'reference' => $reservation->reference,
                'guest' => $guest->full_name,
                'rooms' => $locked->pluck('number')->all(),
            ]);
            Notifier::toPermission(['frontdesk.checkin', 'dashboard.view'], 'frontdesk.checked_in', $guest->full_name.' checked in', 'Room '.$locked->pluck('number')->implode(', ').' · until '.$reservation->check_out_date->format('M j'), 'success', ['reservation_id' => $reservation->id], '/front-desk', $user->id);
            Notifier::operations('frontdesk', 'checked_in', [$reservation->id]);

            return $reservation;
        });

        return $this->reservations->fresh($result);
    }

    /** Book-and-check-in for guests arriving without a reservation. */
    public function walkIn(array $data, User $user): Reservation
    {
        $data['check_in'] = today()->toDateString();
        $data['source'] = 'walk_in';
        $data['confirm'] = true;

        return DB::transaction(function () use ($data, $user) {
            $reservation = $this->reservations->create($data, $user);

            return $this->checkIn($reservation, array_merge($data['guest'] ?? [], ['notes' => 'Walk-in guest']), $user);
        });
    }

    /* ------------------------------------------------------------------ */
    /*  Check-out                                                           */
    /* ------------------------------------------------------------------ */

    /**
     * @param  array{payment?: array{amount: float, method: string, reference?: string, idempotency_key?: string}, settle_later?: bool, notes?: string}  $data
     */
    public function checkOut(Reservation $reservation, array $data, User $user): array
    {
        $result = DB::transaction(function () use ($reservation, $data, $user) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            if ($reservation->status !== Status::CHECKED_IN) {
                throw ValidationException::withMessages(['status' => ['Only in-house guests can be checked out.']]);
            }

            $this->truncateEarlyDeparture($reservation, $user);

            $invoice = $this->billing->openFolio($reservation, $user);
            $this->billing->syncDraftFolio($reservation);
            $invoice = $this->billing->issue($invoice->fresh(), $user);

            if (! empty($data['payment']['amount']) && (float) $data['payment']['amount'] > 0) {
                $this->billing->recordPayment($invoice, $data['payment'], $user);
                $invoice->refresh();
            }

            $balance = Money::round($invoice->balance_due);
            if ($balance > 0) {
                if (empty($data['settle_later'])) {
                    throw ValidationException::withMessages(['payment.amount' => [sprintf(
                        'Outstanding balance of %.2f must be settled, or the folio transferred to accounts receivable (settle later).',
                        $balance,
                    )]]);
                }
                if (! $user->can('billing.manage')) {
                    throw ValidationException::withMessages(['settle_later' => ['Only billing managers can release a guest with an open balance.']]);
                }
            }

            $roomNumbers = [];
            foreach ($reservation->rooms()->with('room')->get() as $line) {
                $room = $line->room;
                $roomNumbers[] = $room->number;
                $blocked = MaintenanceRequest::query()->where('room_id', $room->id)->where('blocks_room', true)->whereIn('status', TaskStatus::MT_ACTIVE)->exists();

                if ($room->status === RoomStatus::OCCUPIED) {
                    $this->rooms->transition($room, $blocked ? RoomStatus::MAINTENANCE : RoomStatus::NEEDS_CLEANING, 'Checked out · '.$reservation->reference, $user->id);
                }

                // Departure triggers the turnover clean automatically.
                try {
                    $this->housekeeping->create([
                        'room_id' => $room->id,
                        'reservation_id' => $reservation->id,
                        'type' => 'checkout_clean',
                        'notes' => 'Departure of '.$reservation->guest->full_name.' ('.$reservation->reference.')',
                    ], $user);
                } catch (ValidationException) {
                    // An open turnover task already exists for this room.
                }
            }

            $reservation->rooms()->update(['is_blocking' => false]);
            $this->reservations->applyTransition($reservation, Status::CHECKED_OUT, $data['notes'] ?? ($balance > 0 ? 'Checked out — balance transferred to receivables' : 'Checked out — folio settled'), $user, [
                'checked_out_at' => now(),
            ]);

            ActivityLogger::log('frontdesk.check_out', $user, $reservation, [
                'reference' => $reservation->reference,
                'invoice' => $invoice->number,
                'balance' => $balance,
            ]);
            Notifier::toPermission(['housekeeping.manage', 'housekeeping.execute'], 'housekeeping.checkout', 'Departure: room '.implode(', ', $roomNumbers), 'Turnover clean created', 'info', ['reservation_id' => $reservation->id], '/housekeeping', $user->id);
            if ($balance > 0) {
                Notifier::toPermission('billing.manage', 'billing.pending_payment', 'Open balance on '.$invoice->number, sprintf('%s checked out owing %.2f', $reservation->guest->full_name, $balance), 'warning', ['invoice_id' => $invoice->id], '/billing?open='.$invoice->id, $user->id);
            }
            Notifier::operations('frontdesk', 'checked_out', [$reservation->id]);

            return ['reservation' => $reservation, 'invoice' => $invoice->fresh()];
        });

        return [
            'reservation' => $this->reservations->fresh($result['reservation']),
            'invoice' => $result['invoice']->load(['items', 'payments']),
        ];
    }

    /**
     * What check-out would bill right now (early-departure truncation,
     * all posted services, tax, payments) — computed inside a transaction
     * that is always rolled back, so the preview runs the exact same code
     * path as the real check-out without persisting anything.
     */
    public function checkoutPreview(Reservation $reservation, User $user): array
    {
        if ($reservation->status !== Status::CHECKED_IN) {
            throw ValidationException::withMessages(['status' => ['Only in-house guests can be checked out.']]);
        }

        $bookedOut = $reservation->check_out_date->toDateString();
        DB::beginTransaction();
        try {
            $locked = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            $this->truncateEarlyDeparture($locked, $user);
            $invoice = $this->billing->openFolio($locked, $user);
            $this->billing->syncDraftFolio($locked);
            $invoice = $invoice->fresh(['items', 'payments']);
            $snapshot = [
                'invoice' => $invoice,
                'early_departure' => $locked->fresh()->check_out_date->toDateString() !== $bookedOut,
                'booked_check_out' => $bookedOut,
                'charged_check_out' => $locked->fresh()->check_out_date->toDateString(),
            ];
        } finally {
            DB::rollBack();
        }

        return $snapshot;
    }

    /** Guest leaves before the booked departure: bill only the nights used. */
    private function truncateEarlyDeparture(Reservation $reservation, User $user): void
    {
        $today = CarbonImmutable::today();
        if (CarbonImmutable::parse($reservation->check_out_date)->lte($today)) {
            return;
        }

        $newOut = $today->max(CarbonImmutable::parse($reservation->check_in_date)->addDay());

        /** @var ReservationRoom $line */
        foreach ($reservation->rooms()->get() as $line) {
            $kept = array_values(array_filter($line->nightly_rates, fn ($n) => $n['date'] < $newOut->toDateString()));
            $line->forceFill([
                'check_out_date' => $newOut->toDateString(),
                'nights' => count($kept),
                'nightly_rates' => $kept,
                'subtotal' => Money::round(array_sum(array_column($kept, 'rate'))),
            ])->save();
        }

        $original = $reservation->check_out_date->toDateString();
        $reservation->forceFill(['check_out_date' => $newOut->toDateString()])->save();
        $this->reservations->recordHistory($reservation, $reservation->status, $reservation->status, "Early departure: stay shortened from {$original} to {$newOut->toDateString()}", $user);
    }

    /* ------------------------------------------------------------------ */
    /*  Desk boards                                                         */
    /* ------------------------------------------------------------------ */

    public function board(): array
    {
        $with = ['guest', 'rooms.room', 'rooms.roomType', 'payments', 'invoice'];

        return [
            'arrivals' => Reservation::query()->with($with)
                ->whereIn('status', [Status::PENDING, Status::CONFIRMED])
                ->whereDate('check_in_date', '<=', today())
                ->whereDate('check_out_date', '>', today())
                ->orderBy('check_in_date')->get(),
            'in_house' => Reservation::query()->with($with)
                ->where('status', Status::CHECKED_IN)
                ->orderBy('check_out_date')->get(),
            'departures' => Reservation::query()->with($with)
                ->where('status', Status::CHECKED_IN)
                ->whereDate('check_out_date', '<=', today())
                ->orderBy('check_out_date')->get(),
            'departed_today' => Reservation::query()->with($with)
                ->where('status', Status::CHECKED_OUT)
                ->whereDate('checked_out_at', today())
                ->latest('checked_out_at')->get(),
        ];
    }

    public function folio(Reservation $reservation, User $user): ?Invoice
    {
        // Only an in-house stay gets a live folio on demand; otherwise show
        // whatever was already posted (e.g. pre-arranged services).
        if ($reservation->status === Status::CHECKED_IN) {
            $invoice = $this->billing->openFolio($reservation, $user);
            $this->billing->syncDraftFolio($reservation);

            return $invoice->fresh(['items', 'payments']);
        }

        return $reservation->invoice?->load(['items', 'payments']);
    }
}
