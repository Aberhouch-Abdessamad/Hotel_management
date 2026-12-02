<?php

namespace Database\Seeders;

use App\Models\ActivityLog;
use App\Models\Discount;
use App\Models\Guest;
use App\Models\HousekeepingTask;
use App\Models\Invoice;
use App\Models\MaintenanceRequest;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\Room;
use App\Models\Service;
use App\Models\ServiceOrder;
use App\Models\User;
use App\Services\Billing\BillingService;
use App\Services\Pricing\PricingService;
use App\Support\Money;
use App\Support\ReservationStatus as RS;
use App\Support\RoomStatus;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Four months of believable operating history plus a live "today":
 * checked-out stays with settled folios, in-house guests with running
 * folios, today's arrivals and departures, future bookings, cancellations,
 * no-shows, turnover tasks and maintenance — all priced by the real
 * PricingService and billed through the real BillingService, so every
 * dashboard and report number is derived, never typed in.
 *
 * Deterministic (fixed seed) and skipped if reservations already exist.
 */
class OperationsSeeder extends Seeder
{
    private const HISTORY_DAYS = 120;
    private const FUTURE_DAYS = 75;

    private CarbonImmutable $today;
    private PricingService $pricing;
    private BillingService $billing;
    private array $users = [];
    private array $guestIds = [];
    private $services;
    private int $refSeq = 0;
    /** @var list<int> rooms whose seeded status (maintenance/turnover) excludes an in-house guest */
    private array $noInHouse = [];

    public function run(): void
    {
        if (Reservation::query()->exists()) {
            $this->command?->warn('Reservations already exist — skipping operational history.');

            return;
        }

        mt_srand(20261202);
        $this->today = CarbonImmutable::today();
        $this->pricing = app(PricingService::class);
        $this->billing = app(BillingService::class);
        $this->users = User::query()->pluck('id', 'email')->all();
        $this->services = Service::query()->where('is_active', true)->get();
        $this->guestIds = $this->seedGuests();

        DB::transaction(function () {
            $this->seedStays();
            $this->seedHousekeeping();
            $this->seedMaintenance();
            $this->seedRecentActivity();
        });

        $this->billing->markOverdue();
    }

    /* ------------------------------------------------------------------ */

    private function seedGuests(): array
    {
        $first = ['Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Mateo', 'Mia', 'Lucas', 'Chloé', 'Omar', 'Leila', 'Kenji', 'Aiko', 'Rafael', 'Ines', 'Jonas', 'Freya', 'Arjun', 'Zara', 'Tomás', 'Nadia', 'Felix', 'Hana', 'Diego', 'Amelia', 'Youssef', 'Sven', 'Clara', 'Malik', 'Elif', 'Grace', 'Pedro', 'Anya', 'Karim', 'Lena', 'Ethan', 'Sara', 'Mohammed', 'Julia', 'Adrian'];
        $last = ['Bennett', 'Schneider', 'Haddad', 'Kowalski', 'Lindqvist', 'Moreno', 'Nakamura', 'Okoye', 'Duarte', 'Fischer', 'Alaoui', 'Rossi', 'Van Dijk', 'Chen', 'Kaur', 'Novak', 'Laurent', 'Becker', 'Santos', 'Yilmaz', 'Hughes', 'Martins', 'Ivanova', 'Berg', 'El Amrani', 'Costa', 'Murphy', 'Weber', 'Park', 'Andersen'];
        $countries = ['American', 'British', 'German', 'French', 'Spanish', 'Moroccan', 'Italian', 'Dutch', 'Japanese', 'Canadian', 'Emirati', 'Swedish', 'Brazilian', 'Indian', 'Australian', 'Turkish', 'Polish', 'Portuguese'];

        $existing = Guest::query()->pluck('email')->all();
        for ($i = 0; $i < 70; $i++) {
            $f = $first[$i % count($first)];
            $l = $last[($i * 7 + 3) % count($last)];
            $email = Str::slug($f.'.'.$l, '.').($i > 39 ? $i : '').'@example.com';
            if (in_array($email, $existing, true)) {
                continue;
            }
            Guest::create([
                'full_name' => "{$f} {$l}",
                'email' => $email,
                'phone' => '+'.mt_rand(1, 97).' '.mt_rand(200, 999).' '.mt_rand(100, 999).' '.mt_rand(1000, 9999),
                'id_type' => $i % 5 === 0 ? 'national_id' : 'passport',
                'id_number' => strtoupper(Str::random(2)).mt_rand(1000000, 9999999),
                'nationality' => $countries[$i % count($countries)],
                'date_of_birth' => CarbonImmutable::create(mt_rand(1958, 2002), mt_rand(1, 12), mt_rand(1, 28))->toDateString(),
                'dedup_key' => (string) Str::ulid(),
            ]);
        }

        return Guest::query()->pluck('id')->all();
    }

    /**
     * Walk each room's calendar from the history start to the future
     * horizon, laying down stays separated by realistic gaps.
     */
    private function seedStays(): void
    {
        $rooms = Room::query()->with('roomType')->where('is_active', true)->orderBy('number')->get();
        // Rooms with a seeded non-sellable status must not have an in-house guest.
        $noInHouse = $this->noInHouse = $rooms->filter(fn ($r) => $r->status !== RoomStatus::AVAILABLE)->pluck('id')->all();
        $start = $this->today->subDays(self::HISTORY_DAYS);
        $end = $this->today->addDays(self::FUTURE_DAYS);

        foreach ($rooms as $room) {
            $cursor = $start->addDays(mt_rand(0, 4));
            while ($cursor->lt($end)) {
                $nights = $this->pickNights($room->roomType->name);
                $in = $cursor;
                $out = $in->addDays($nights);

                // Occupancy tapers into the future (pickup not yet happened).
                $daysAhead = (int) $this->today->diffInDays($in, false);
                $skipChance = $daysAhead > 45 ? 55 : ($daysAhead > 21 ? 35 : ($daysAhead > 0 ? 18 : 0));
                $inHouse = $in->lte($this->today) && $out->gt($this->today);

                if ($inHouse && in_array($room->id, $noInHouse, true)) {
                    // Turnover rooms: guest left this morning.
                    $out = $this->today;
                    if ($out->lte($in)) {
                        $cursor = $this->today->addDays(mt_rand(1, 2));
                        continue;
                    }
                }

                if (mt_rand(1, 100) > $skipChance) {
                    $this->createStay($room, $in, $out);
                }

                $gap = mt_rand(1, 100) <= 55 ? 0 : mt_rand(1, 4);
                $cursor = $out->addDays($gap);
            }
        }
    }

    private function pickNights(string $type): int
    {
        $r = mt_rand(1, 100);
        $base = match (true) {
            $r <= 22 => 1, $r <= 48 => 2, $r <= 68 => 3, $r <= 82 => 4, $r <= 91 => 5, $r <= 97 => 7, default => 10,
        };

        return str_contains($type, 'Suite') && $base === 1 ? 2 : $base;
    }

    private function createStay(Room $room, CarbonImmutable $in, CarbonImmutable $out): void
    {
        $guestId = $this->guestIds[array_rand($this->guestIds)];
        $party = min($room->roomType->max_occupancy, mt_rand(1, 100) <= 55 ? 2 : mt_rand(1, $room->roomType->max_occupancy));
        $leadDays = [0, 1, 3, 7, 14, 21, 30, 45, 60][mt_rand(0, 8)];
        $createdAt = $in->subDays($leadDays)->setTime(mt_rand(8, 21), mt_rand(0, 59));
        if ($createdAt->gt(now())) {
            // Future stays were booked over the past weeks; a handful today.
            $createdAt = mt_rand(1, 100) <= 4
                ? CarbonImmutable::now()->subMinutes(mt_rand(30, 500))
                : $this->today->subDays(mt_rand(1, 45))->setTime(mt_rand(8, 21), mt_rand(0, 59));
        }
        $source = ['direct', 'direct', 'website', 'website', 'ota', 'ota', 'ota', 'phone', 'corporate', 'walk_in'][mt_rand(0, 9)];
        if ($leadDays === 0) {
            $source = 'walk_in';
        }

        // Status by timeline position.
        $roll = mt_rand(1, 100);
        if ($out->lte($this->today)) {
            $status = $roll <= 6 ? RS::CANCELLED : ($roll <= 9 ? RS::NO_SHOW : RS::CHECKED_OUT);
            if ($out->eq($this->today) && $status === RS::CHECKED_OUT && mt_rand(1, 100) <= 45 && ! in_array($room->id, $this->noInHouse, true)) {
                $status = RS::CHECKED_IN; // departure still to be processed today
            }
        } elseif ($in->lte($this->today)) {
            $status = $in->eq($this->today) && mt_rand(1, 100) <= 55 ? RS::CONFIRMED : RS::CHECKED_IN;
            // The previous guest in this room has not departed yet.
            if ($status === RS::CHECKED_IN && $room->fresh()->status === RoomStatus::OCCUPIED) {
                $status = RS::CONFIRMED;
            }
        } else {
            $status = $roll <= 7 ? RS::CANCELLED : ($roll <= 22 ? RS::PENDING : RS::CONFIRMED);
        }

        $nightly = $this->pricing->nightlyRates($room->roomType, $in, $out);
        $subtotal = Money::round(array_sum(array_column($nightly, 'rate')));

        $discount = null;
        $discountAmount = 0.0;
        if (in_array($source, ['direct', 'website', 'corporate'], true) && mt_rand(1, 100) <= 18) {
            $discount = Discount::query()->where('code', $source === 'corporate' ? 'CORPWV' : (count($nightly) >= 5 ? 'LONGSTAY15' : 'WELCOME10'))->first();
            $discountAmount = $discount ? Money::percentOf($subtotal, (float) $discount->value) : 0;
        }
        $tax = Money::percentOf($subtotal - $discountAmount, 10);
        $total = Money::round($subtotal - $discountAmount + $tax);

        $clerk = $this->users[['receptionist@luxora.test', 'receptionist@luxora.test', 'manager@luxora.test'][mt_rand(0, 2)]] ?? null;

        $reservation = new Reservation([
            'reference' => sprintf('LX-%s-%s', $createdAt->format('ymd'), strtoupper(base_convert((string) (46656 + $this->refSeq++ * 37 + mt_rand(0, 36)), 10, 36))),
            'guest_id' => $guestId,
            'status' => $status,
            'source' => $source,
            'check_in_date' => $in->toDateString(),
            'check_out_date' => $out->toDateString(),
            'adults' => max(1, $party - (mt_rand(1, 100) <= 15 && $party > 1 ? 1 : 0)),
            'children' => 0,
            'subtotal' => $subtotal,
            'discount_id' => $discount?->id,
            'discount_type' => $discount?->type,
            'discount_value' => $discount ? (float) $discount->value : 0,
            'discount_amount' => $discountAmount,
            'tax_rate' => 10,
            'tax_amount' => $tax,
            'total_amount' => $total,
            'deposit_required' => Money::percentOf($total, 30),
            'special_requests' => mt_rand(1, 100) <= 15 ? ['High floor, quiet room please.', 'Arriving late (around 23:00).', 'Celebrating an anniversary.', 'Feather-free pillows.', 'Crib required.'][mt_rand(0, 4)] : null,
            'created_by' => $clerk,
        ]);
        $reservation->children = $party - $reservation->adults;
        $reservation->created_at = $createdAt;
        $reservation->updated_at = $createdAt;
        if ($discount) {
            $discount->increment('times_used');
        }

        $confirmedAt = $createdAt->addMinutes(mt_rand(5, 240));
        $arrivalTime = $in->setTime(mt_rand(13, 21), mt_rand(0, 59));
        $departTime = $out->setTime(mt_rand(7, 11), mt_rand(0, 59));
        if ($departTime->gt(now())) {
            $departTime = CarbonImmutable::now()->subMinutes(mt_rand(10, 120));
        }
        if ($arrivalTime->gt(now())) {
            $arrivalTime = CarbonImmutable::now()->subMinutes(mt_rand(10, 300));
        }

        $history = [[null, RS::PENDING, 'Reservation created', $createdAt]];
        if (in_array($status, [RS::CONFIRMED, RS::CHECKED_IN, RS::CHECKED_OUT, RS::NO_SHOW], true)) {
            $reservation->confirmed_at = $confirmedAt;
            $history[] = [RS::PENDING, RS::CONFIRMED, 'Reservation confirmed', $confirmedAt];
        }
        if (in_array($status, [RS::CHECKED_IN, RS::CHECKED_OUT], true)) {
            $reservation->checked_in_at = $arrivalTime;
            $history[] = [RS::CONFIRMED, RS::CHECKED_IN, 'Guest checked in', $arrivalTime];
        }
        if ($status === RS::CHECKED_OUT) {
            $reservation->checked_out_at = $departTime;
            $history[] = [RS::CHECKED_IN, RS::CHECKED_OUT, 'Checked out — folio settled', $departTime];
        }
        if ($status === RS::CANCELLED) {
            $cancelAt = $createdAt->addDays(mt_rand(0, max(0, $leadDays - 1)))->addHours(2);
            $cancelAt = $cancelAt->gt(now()) ? CarbonImmutable::now()->subHour() : $cancelAt;
            $reason = ['Change of travel plans', 'Found alternative accommodation', 'Flight cancelled', 'Duplicate booking', 'Business trip postponed'][mt_rand(0, 4)];
            $reservation->cancelled_at = $cancelAt;
            $reservation->cancellation_reason = $reason;
            $history[] = [RS::PENDING, RS::CANCELLED, $reason, $cancelAt];
        }
        if ($status === RS::NO_SHOW) {
            $history[] = [RS::CONFIRMED, RS::NO_SHOW, 'Automatic no-show (night audit)', $in->addDay()->setTime(2, 0)];
        }
        $reservation->save();

        $line = $reservation->rooms()->create([
            'room_id' => $room->id,
            'room_type_id' => $room->room_type_id,
            'check_in_date' => $in->toDateString(),
            'check_out_date' => $out->toDateString(),
            'nights' => count($nightly),
            'nightly_rates' => array_map(fn ($n) => ['date' => $n['date'], 'rate' => $n['rate'], 'rules' => array_column($n['rules'], 'name')], $nightly),
            'subtotal' => $subtotal,
            'is_blocking' => in_array($status, RS::BLOCKING, true),
        ]);

        foreach ($history as [$from, $to, $note, $at]) {
            $reservation->statusHistory()->create(['from_status' => $from, 'to_status' => $to, 'note' => $note, 'user_id' => $clerk, 'created_at' => $at]);
        }

        $this->seedMoney($reservation, $room, $status, $createdAt, $arrivalTime, $departTime, $clerk);

        // Room state for live stays.
        if ($status === RS::CHECKED_IN) {
            $room->forceFill(['status' => RoomStatus::OCCUPIED, 'status_note' => 'Checked in · '.$reservation->reference, 'status_changed_at' => $arrivalTime])->save();
        } elseif ($status === RS::CONFIRMED && $in->eq($this->today) && $room->status === RoomStatus::AVAILABLE) {
            $room->forceFill(['status' => RoomStatus::RESERVED, 'status_note' => 'Arrival today · '.$reservation->reference, 'status_changed_at' => now()->setTime(6, 0)])->save();
        }
    }

    private function seedMoney(Reservation $reservation, Room $room, string $status, CarbonImmutable $createdAt, CarbonImmutable $arrival, CarbonImmutable $departure, ?int $clerk): void
    {
        $methods = ['card', 'card', 'card', 'cash', 'bank_transfer', 'mobile'];
        $accountant = $this->users['accountant@luxora.test'] ?? $clerk;

        // Deposit on roughly half of bookings with lead time.
        $depositAmount = 0.0;
        if ($status !== RS::NO_SHOW && $reservation->source !== 'walk_in' && mt_rand(1, 100) <= 55) {
            $depositAmount = (float) $reservation->deposit_required;
            Payment::create([
                'reservation_id' => $reservation->id, 'type' => 'deposit', 'method' => 'card',
                'amount' => $depositAmount, 'reference' => 'AUTH-'.strtoupper(Str::random(8)),
                'received_by' => $clerk, 'paid_at' => $createdAt->addMinutes(mt_rand(5, 60)),
            ]);
        }

        if ($status === RS::CANCELLED && $depositAmount > 0) {
            $deposit = Payment::query()->where('reservation_id', $reservation->id)->first();
            if (mt_rand(1, 100) <= 70) {
                Payment::create([
                    'reservation_id' => $reservation->id, 'type' => 'refund', 'method' => 'card',
                    'amount' => $depositAmount, 'refunds_payment_id' => $deposit->id,
                    'notes' => 'Cancelled within free-cancellation window', 'received_by' => $accountant,
                    'paid_at' => ($reservation->cancelled_at ?? now())->copy()->addHours(3)->min(now()),
                ]);
            }

            return;
        }

        if (! in_array($status, [RS::CHECKED_IN, RS::CHECKED_OUT], true)) {
            return;
        }

        $invoice = $this->billing->openFolio($reservation);
        $invoice->forceFill(['created_at' => $arrival, 'created_by' => $clerk])->save();

        // Ancillary spend during the stay.
        $nights = $reservation->nights();
        $orders = mt_rand(0, min(4, $nights + 1));
        for ($i = 0; $i < $orders; $i++) {
            $service = $this->services[mt_rand(0, $this->services->count() - 1)];
            $qty = $service->unit === 'unit' ? mt_rand(18, 160) : ($service->unit === 'item' ? mt_rand(1, 4) : 1);
            $day = CarbonImmutable::parse($reservation->check_in_date)->addDays(mt_rand(0, max(0, $nights - 1)));
            if ($day->gt($this->today)) {
                $day = $this->today;
            }
            $order = ServiceOrder::create([
                'reservation_id' => $reservation->id, 'service_id' => $service->id, 'room_id' => $room->id,
                'quantity' => $qty, 'unit_price' => $service->price, 'total' => Money::round($qty * (float) $service->price),
                'status' => $status === RS::CHECKED_OUT || mt_rand(1, 100) <= 70 ? 'delivered' : 'ordered',
                'ordered_by' => $clerk,
            ]);
            $at = $day->setTime(mt_rand(7, 22), mt_rand(0, 59))->min(now());
            $order->forceFill(['created_at' => $at, 'updated_at' => $at, 'delivered_at' => $order->status === 'delivered' ? $at->addMinutes(25) : null])->save();
            $invoice->items()->create([
                'type' => 'service', 'description' => $service->name.($qty > 1 ? " × {$qty}" : ''),
                'service_date' => $day->toDateString(), 'quantity' => $qty, 'unit_price' => $service->price,
                'amount' => Money::round($qty * (float) $service->price), 'service_order_id' => $order->id, 'created_by' => $clerk,
            ]);
        }
        $this->billing->recalculate($invoice);

        if ($status === RS::CHECKED_IN) {
            return; // running folio stays Draft until departure
        }

        // Departure: issue and settle (a few go to receivables).
        $invoice->forceFill([
            'status' => 'issued',
            'issued_at' => $departure,
            'due_date' => $departure->addDays(14)->toDateString(),
        ])->save();
        $invoice = $this->billing->recalculate($invoice);

        $settle = mt_rand(1, 100);
        $balance = (float) $invoice->balance_due;
        if ($balance > 0) {
            $method = $methods[mt_rand(0, count($methods) - 1)];
            if ($settle <= 88) {
                Payment::create(['reservation_id' => $reservation->id, 'invoice_id' => $invoice->id, 'type' => 'payment', 'method' => $method,
                    'amount' => $balance, 'reference' => $method === 'card' ? 'TXN-'.strtoupper(Str::random(10)) : null,
                    'received_by' => $clerk, 'paid_at' => $departure]);
            } elseif ($settle <= 95) {
                $part = Money::round($balance * mt_rand(30, 70) / 100);
                Payment::create(['reservation_id' => $reservation->id, 'invoice_id' => $invoice->id, 'type' => 'payment', 'method' => $method,
                    'amount' => $part, 'reference' => 'TXN-'.strtoupper(Str::random(10)), 'received_by' => $clerk, 'paid_at' => $departure]);
                $invoice->forceFill(['notes' => 'Balance invoiced to company account.'])->save();
            } else {
                $invoice->forceFill(['notes' => 'Corporate account — settle on statement.'])->save();
            }

            // Receivables older than ~3 weeks have normally been collected.
            if ($settle > 88 && $departure->lt($this->today->subDays(mt_rand(18, 40)))) {
                $this->billing->recalculate($invoice);
                Payment::create(['reservation_id' => $reservation->id, 'invoice_id' => $invoice->id, 'type' => 'payment', 'method' => 'bank_transfer',
                    'amount' => (float) $invoice->fresh()->balance_due, 'reference' => 'WIRE-'.strtoupper(Str::random(8)),
                    'notes' => 'Settled from company account', 'received_by' => $accountant, 'paid_at' => $departure->addDays(mt_rand(6, 16))->setTime(10, 30)]);
            }
        }
        $this->billing->recalculate($invoice);
    }

    private function seedHousekeeping(): void
    {
        $rosa = $this->users['housekeeping@luxora.test'] ?? null;
        $manager = $this->users['manager@luxora.test'] ?? null;

        // History: turnover cleans for departures in the last 10 days.
        Reservation::query()->with('rooms')->where('status', RS::CHECKED_OUT)
            ->whereDate('check_out_date', '>=', $this->today->subDays(10))
            ->whereDate('check_out_date', '<', $this->today)
            ->get()
            ->each(function (Reservation $r) use ($rosa, $manager) {
                $start = CarbonImmutable::parse($r->checked_out_at)->addMinutes(mt_rand(20, 120));
                $done = $start->addMinutes(mt_rand(28, 55));
                foreach ($r->rooms as $line) {
                    HousekeepingTask::create([
                        'room_id' => $line->room_id, 'reservation_id' => $r->id, 'type' => 'checkout_clean',
                        'priority' => 'normal', 'status' => 'inspected', 'requires_inspection' => true,
                        'scheduled_for' => $r->check_out_date->toDateString(), 'assigned_to' => $rosa,
                        'assigned_at' => $start->subMinutes(10), 'started_at' => $start, 'completed_at' => $done,
                        'inspected_at' => $done->addMinutes(mt_rand(10, 40)), 'inspected_by' => $manager, 'created_by' => $manager,
                    ]);
                }
            });

        // Today's board: rooms in turnover states get the matching live task.
        foreach (Room::query()->whereIn('status', [RoomStatus::NEEDS_CLEANING, RoomStatus::CLEANING])->get() as $room) {
            $departed = Reservation::query()->whereHas('rooms', fn ($q) => $q->where('room_id', $room->id))
                ->where('status', RS::CHECKED_OUT)->latest('checked_out_at')->first();
            $deep = str_contains((string) $room->status_note, 'Deep clean');
            $inProgress = $room->status === RoomStatus::CLEANING && ! $deep;
            $awaitingInspection = $deep;

            HousekeepingTask::create([
                'room_id' => $room->id,
                'reservation_id' => $deep ? null : $departed?->id,
                'type' => $deep ? 'deep_clean' : 'checkout_clean',
                'priority' => app(\App\Services\Operations\HousekeepingService::class)->suggestPriority($room) === 'urgent' ? 'urgent' : ($deep ? 'normal' : 'high'),
                'status' => $awaitingInspection ? 'completed' : ($inProgress ? 'in_progress' : 'pending'),
                'requires_inspection' => true,
                'scheduled_for' => $this->today->toDateString(),
                'assigned_to' => $inProgress || $awaitingInspection ? $rosa : null,
                'assigned_at' => $inProgress || $awaitingInspection ? now()->subMinutes(90) : null,
                'started_at' => $inProgress || $awaitingInspection ? now()->subMinutes(50) : null,
                'completed_at' => $awaitingInspection ? now()->subMinutes(8) : null,
                'notes' => $room->status_note,
                'created_by' => $manager,
            ]);
        }

        // Departures already processed today → needs cleaning + pending task.
        Reservation::query()->with('rooms.room')->where('status', RS::CHECKED_OUT)->whereDate('check_out_date', $this->today)->get()
            ->each(function (Reservation $r) use ($manager) {
                foreach ($r->rooms as $line) {
                    $room = $line->room;
                    if (! in_array($room->status, [RoomStatus::AVAILABLE, RoomStatus::RESERVED], true)) {
                        continue;
                    }
                    $room->forceFill(['status' => RoomStatus::NEEDS_CLEANING, 'status_note' => 'Checked out · '.$r->reference, 'status_changed_at' => $r->checked_out_at])->save();
                    HousekeepingTask::create([
                        'room_id' => $room->id, 'reservation_id' => $r->id, 'type' => 'checkout_clean',
                        'priority' => app(\App\Services\Operations\HousekeepingService::class)->suggestPriority($room),
                        'status' => 'pending', 'requires_inspection' => true, 'scheduled_for' => $this->today->toDateString(),
                        'notes' => 'Departure of '.$r->guest->full_name, 'created_by' => $manager,
                    ]);
                }
            });

        // Stay-over service for a few in-house rooms.
        Reservation::query()->with('rooms')->where('status', RS::CHECKED_IN)->whereDate('check_out_date', '>', $this->today)->limit(4)->get()
            ->each(function (Reservation $r) use ($rosa, $manager) {
                HousekeepingTask::create([
                    'room_id' => $r->rooms->first()->room_id, 'reservation_id' => $r->id, 'type' => 'stayover',
                    'priority' => 'low', 'status' => 'assigned', 'requires_inspection' => false,
                    'scheduled_for' => $this->today->toDateString(), 'assigned_to' => $rosa, 'assigned_at' => now()->subHour(),
                    'created_by' => $manager,
                ]);
            });
    }

    private function seedMaintenance(): void
    {
        $tomas = $this->users['maintenance@luxora.test'] ?? null;
        $manager = $this->users['manager@luxora.test'] ?? null;
        $rosa = $this->users['housekeeping@luxora.test'] ?? null;
        $ref = fn (CarbonImmutable $d) => 'MT-'.$d->format('ymd').'-'.strtoupper(Str::random(3));

        // Live blocking work matching the seeded room states.
        $live = [
            '309' => ['AC compressor replacement', 'hvac', 'high', 'in_progress', 'Unit short-cycling; compressor failed pressure test. Replacement part on site.'],
            '110' => ['Bathroom regrouting', 'plumbing', 'normal', 'assigned', 'Grout cracking around shower tray; water staining on adjacent wall.'],
        ];
        foreach ($live as $number => [$title, $cat, $prio, $status, $desc]) {
            $room = Room::query()->where('number', $number)->first();
            if (! $room) {
                continue;
            }
            $opened = $this->today->subDays(mt_rand(1, 3))->setTime(9, 15);
            MaintenanceRequest::create([
                'reference' => $ref($opened), 'room_id' => $room->id, 'title' => $title, 'description' => $desc,
                'category' => $cat, 'priority' => $prio, 'status' => $status, 'blocks_room' => true,
                'reported_by' => $manager, 'assigned_to' => $tomas, 'assigned_at' => $opened->addHour(),
                'started_at' => $status === 'in_progress' ? $opened->addHours(3) : null,
                'created_at' => $opened, 'updated_at' => $opened,
            ]);
        }

        // Non-blocking open items around the property.
        MaintenanceRequest::create(['reference' => $ref($this->today), 'room_id' => null, 'location' => 'Lobby — main entrance', 'title' => 'Revolving door sensor intermittent',
            'category' => 'electrical', 'priority' => 'urgent', 'status' => 'open', 'blocks_room' => false, 'reported_by' => $manager]);
        if ($occupied = Room::query()->where('status', RoomStatus::OCCUPIED)->first()) {
            MaintenanceRequest::create(['reference' => $ref($this->today), 'room_id' => $occupied->id, 'title' => 'TV remote not pairing',
                'category' => 'appliance', 'priority' => 'low', 'status' => 'completed', 'blocks_room' => false, 'reported_by' => $rosa,
                'assigned_to' => $tomas, 'assigned_at' => now()->subHours(3), 'started_at' => now()->subHours(2), 'completed_at' => now()->subHour(),
                'resolution_notes' => 'Replaced remote and re-paired with set-top box.', 'parts_cost' => 18.50, 'labor_cost' => 15]);
        }

        // Resolved history with costs.
        $history = [
            ['Leaking shower mixer', 'plumbing', 'high', 85, 60], ['Bedside lamp wiring fault', 'electrical', 'normal', 12, 30],
            ['Wardrobe door off hinge', 'furniture', 'low', 9, 20], ['Mini bar not cooling', 'appliance', 'normal', 140, 45],
            ['Thermostat unresponsive', 'hvac', 'high', 65, 50], ['Blocked basin drain', 'plumbing', 'normal', 0, 35],
            ['Balcony door lock stiff', 'general', 'normal', 22, 25], ['Desk chair hydraulic failure', 'furniture', 'low', 95, 10],
            ['Kettle element burnt out', 'appliance', 'low', 29, 5], ['Ceiling extractor fan noisy', 'hvac', 'normal', 48, 40],
            ['Toilet cistern running', 'plumbing', 'normal', 16, 30], ['Key card reader battery', 'electrical', 'high', 7, 15],
        ];
        $rooms = Room::query()->pluck('id')->all();
        foreach ($history as $i => [$title, $cat, $prio, $parts, $labor]) {
            $opened = $this->today->subDays(mt_rand(5, self::HISTORY_DAYS - 5))->setTime(mt_rand(8, 18), 0);
            MaintenanceRequest::create([
                'reference' => $ref($opened), 'room_id' => $rooms[($i * 5) % count($rooms)], 'title' => $title, 'category' => $cat,
                'priority' => $prio, 'status' => 'verified', 'blocks_room' => $prio === 'high', 'reported_by' => $i % 2 ? $rosa : $manager,
                'assigned_to' => $tomas, 'assigned_at' => $opened->addMinutes(30), 'started_at' => $opened->addHours(1),
                'completed_at' => $opened->addHours(mt_rand(2, 26)), 'verified_at' => $opened->addHours(28), 'verified_by' => $manager,
                'resolution_notes' => 'Repaired and tested.', 'parts_cost' => $parts, 'labor_cost' => $labor,
                'created_at' => $opened, 'updated_at' => $opened->addHours(28),
            ]);
        }
    }

    private function seedRecentActivity(): void
    {
        $rows = [];
        Reservation::query()->with(['guest', 'rooms.room'])->whereNotNull('checked_in_at')
            ->where('checked_in_at', '>=', now()->subDay())->get()
            ->each(function (Reservation $r) use (&$rows) {
                $rows[] = ['frontdesk.check_in', $r->created_by, Reservation::class, $r->id, ['reference' => $r->reference, 'guest' => $r->guest->full_name, 'rooms' => $r->rooms->pluck('room.number')->all()], $r->checked_in_at];
            });
        Reservation::query()->with('guest')->whereNotNull('checked_out_at')
            ->where('checked_out_at', '>=', now()->subDay())->get()
            ->each(function (Reservation $r) use (&$rows) {
                $rows[] = ['frontdesk.check_out', $r->created_by, Reservation::class, $r->id, ['reference' => $r->reference, 'guest' => $r->guest->full_name], $r->checked_out_at];
            });
        Reservation::query()->with('guest')->where('created_at', '>=', now()->subDay())->get()
            ->each(function (Reservation $r) use (&$rows) {
                $rows[] = ['reservations.created', $r->created_by, Reservation::class, $r->id, ['reference' => $r->reference, 'guest' => $r->guest->full_name, 'total' => (float) $r->total_amount], $r->created_at];
            });

        foreach ($rows as [$event, $userId, $type, $id, $props, $at]) {
            ActivityLog::create(['user_id' => $userId, 'event' => $event, 'subject_type' => $type, 'subject_id' => $id,
                'properties' => $props, 'ip_address' => '10.0.0.12', 'user_agent' => 'Seeder', 'created_at' => $at]);
        }
    }
}
