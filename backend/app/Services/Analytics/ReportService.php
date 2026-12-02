<?php

namespace App\Services\Analytics;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\MaintenanceRequest;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\RoomType;
use App\Support\InvoiceStatus;
use App\Support\Money;
use App\Support\ReservationStatus;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;

/**
 * Hotel performance analytics computed from operational records.
 *
 * Definitions (industry standard, per stay-night):
 *  - Room nights available = active rooms × nights in period
 *  - Room nights sold      = nights of Confirmed / Checked-in / Checked-out stays
 *  - Room revenue          = frozen nightly rate net of the booking discount
 *  - Occupancy             = sold / available
 *  - ADR                   = room revenue / room nights sold
 *  - RevPAR                = room revenue / room nights available  (= ADR × Occ)
 *  - Revenue (accrual)     = folio lines by service date, excl. tax, net of credits
 *  - Collections           = payments + deposits − refunds by payment date
 */
class ReportService
{
    public function stayNights(CarbonImmutable $from, CarbonImmutable $to, ?int $roomTypeId = null): array
    {
        $days = [];
        foreach (CarbonPeriod::create($from, $to) as $d) {
            $days[$d->toDateString()] = ['sold' => 0, 'revenue' => 0.0];
        }
        $byType = [];

        ReservationRoom::query()
            ->with('reservation:id,status,subtotal,discount_amount')
            ->whereHas('reservation', fn ($q) => $q->whereIn('status', ReservationStatus::SOLD))
            ->where('check_in_date', '<=', $to->toDateString())
            ->where('check_out_date', '>', $from->toDateString())
            ->when($roomTypeId, fn ($q) => $q->where('room_type_id', $roomTypeId))
            ->get()
            ->each(function (ReservationRoom $line) use (&$days, &$byType) {
                $res = $line->reservation;
                $factor = (float) $res->subtotal > 0 ? 1 - ((float) $res->discount_amount / (float) $res->subtotal) : 1;
                foreach ($line->nightly_rates as $night) {
                    if (! isset($days[$night['date']])) {
                        continue;
                    }
                    $net = (float) $night['rate'] * $factor;
                    $days[$night['date']]['sold']++;
                    $days[$night['date']]['revenue'] += $net;
                    $byType[$line->room_type_id]['sold'] = ($byType[$line->room_type_id]['sold'] ?? 0) + 1;
                    $byType[$line->room_type_id]['revenue'] = ($byType[$line->room_type_id]['revenue'] ?? 0) + $net;
                }
            });

        return [$days, $byType];
    }

    public function performance(CarbonImmutable $from, CarbonImmutable $to, string $granularity = 'day'): array
    {
        $rooms = Room::query()->where('is_active', true)->count();
        [$days, $byType] = $this->stayNights($from, $to);

        $series = [];
        foreach ($days as $date => $row) {
            $bucket = match ($granularity) {
                'week' => CarbonImmutable::parse($date)->startOfWeek()->toDateString(),
                'month' => CarbonImmutable::parse($date)->format('Y-m'),
                default => $date,
            };
            $series[$bucket] ??= ['period' => $bucket, 'sold' => 0, 'available' => 0, 'room_revenue' => 0.0];
            $series[$bucket]['sold'] += $row['sold'];
            $series[$bucket]['available'] += $rooms;
            $series[$bucket]['room_revenue'] += $row['revenue'];
        }

        $revenueByBucket = $this->accrualRevenue($from, $to, $granularity);

        $series = array_values(array_map(function ($b) use ($revenueByBucket) {
            $rev = Money::round($b['room_revenue']);

            return [
                'period' => $b['period'],
                'room_nights_sold' => $b['sold'],
                'room_nights_available' => $b['available'],
                'occupancy' => $b['available'] ? round($b['sold'] / $b['available'] * 100, 1) : 0,
                'room_revenue' => $rev,
                'adr' => $b['sold'] ? Money::round($rev / $b['sold']) : 0,
                'revpar' => $b['available'] ? Money::round($rev / $b['available']) : 0,
                'total_revenue' => $revenueByBucket[$b['period']]['total'] ?? 0,
                'service_revenue' => $revenueByBucket[$b['period']]['service'] ?? 0,
            ];
        }, $series));

        $sold = array_sum(array_column($series, 'room_nights_sold'));
        $available = array_sum(array_column($series, 'room_nights_available'));
        $roomRevenue = Money::round(array_sum(array_column($series, 'room_revenue')));

        $types = RoomType::query()->withCount(['rooms' => fn ($q) => $q->where('is_active', true)])->orderBy('base_price')->get();
        $nights = count($days);

        return [
            'summary' => [
                'room_nights_sold' => $sold,
                'room_nights_available' => $available,
                'occupancy' => $available ? round($sold / $available * 100, 1) : 0,
                'room_revenue' => $roomRevenue,
                'adr' => $sold ? Money::round($roomRevenue / $sold) : 0,
                'revpar' => $available ? Money::round($roomRevenue / $available) : 0,
                'total_revenue' => Money::round(array_sum(array_column($series, 'total_revenue'))),
                'service_revenue' => Money::round(array_sum(array_column($series, 'service_revenue'))),
            ],
            'series' => $series,
            'room_types' => $types->map(function (RoomType $t) use ($byType, $nights) {
                $sold = $byType[$t->id]['sold'] ?? 0;
                $rev = Money::round($byType[$t->id]['revenue'] ?? 0);
                $avail = $t->rooms_count * $nights;

                return [
                    'id' => $t->id,
                    'name' => $t->name,
                    'color_hex' => $t->color_hex,
                    'rooms' => $t->rooms_count,
                    'room_nights_sold' => $sold,
                    'occupancy' => $avail ? round($sold / $avail * 100, 1) : 0,
                    'revenue' => $rev,
                    'adr' => $sold ? Money::round($rev / $sold) : 0,
                    'revpar' => $avail ? Money::round($rev / $avail) : 0,
                ];
            })->values(),
        ];
    }

    /** @return array<string, array{total:float, service:float, accommodation:float}> */
    public function accrualRevenue(CarbonImmutable $from, CarbonImmutable $to, string $granularity = 'day'): array
    {
        $out = [];
        InvoiceItem::query()
            ->whereHas('invoice', fn ($q) => $q->where('status', '!=', InvoiceStatus::CANCELLED))
            ->whereBetween('service_date', [$from->toDateString(), $to->toDateString()])
            ->get(['service_date', 'type', 'amount'])
            ->each(function (InvoiceItem $item) use (&$out, $granularity) {
                $d = CarbonImmutable::parse($item->service_date);
                $bucket = match ($granularity) {
                    'week' => $d->startOfWeek()->toDateString(),
                    'month' => $d->format('Y-m'),
                    default => $d->toDateString(),
                };
                $out[$bucket] ??= ['total' => 0.0, 'service' => 0.0, 'accommodation' => 0.0];
                $out[$bucket]['total'] += (float) $item->amount;
                if ($item->type === 'service') {
                    $out[$bucket]['service'] += (float) $item->amount;
                }
                if ($item->type === 'accommodation') {
                    $out[$bucket]['accommodation'] += (float) $item->amount;
                }
            });

        return array_map(fn ($b) => array_map(fn ($v) => Money::round($v), $b), $out);
    }

    public function reservations(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = Reservation::query()
            ->whereBetween('created_at', [$from->startOfDay(), $to->endOfDay()])
            ->get(['id', 'status', 'source', 'created_at', 'check_in_date', 'check_out_date', 'total_amount']);

        $total = $rows->count();
        $cancelled = $rows->where('status', ReservationStatus::CANCELLED)->count();
        $noShow = $rows->where('status', ReservationStatus::NO_SHOW)->count();

        $daily = [];
        foreach (CarbonPeriod::create($from, $to) as $d) {
            $daily[$d->toDateString()] = ['date' => $d->toDateString(), 'created' => 0, 'cancelled' => 0];
        }
        foreach ($rows as $r) {
            $k = $r->created_at->toDateString();
            if (isset($daily[$k])) {
                $daily[$k]['created']++;
                if ($r->status === ReservationStatus::CANCELLED) {
                    $daily[$k]['cancelled']++;
                }
            }
        }

        $leadTimes = $rows->map(fn ($r) => max(0, $r->created_at->copy()->startOfDay()->diffInDays($r->check_in_date, false)));
        $lengths = $rows->map(fn ($r) => $r->check_in_date->diffInDays($r->check_out_date));

        return [
            'total' => $total,
            'cancelled' => $cancelled,
            'no_show' => $noShow,
            'cancellation_rate' => $total ? round($cancelled / $total * 100, 1) : 0,
            'no_show_rate' => $total ? round($noShow / $total * 100, 1) : 0,
            'average_lead_time_days' => $total ? round($leadTimes->avg(), 1) : 0,
            'average_length_of_stay' => $total ? round($lengths->avg(), 1) : 0,
            'booked_value' => Money::round($rows->whereNotIn('status', [ReservationStatus::CANCELLED])->sum('total_amount')),
            'by_source' => $rows->groupBy('source')->map(fn ($g, $source) => [
                'source' => $source,
                'count' => $g->count(),
                'value' => Money::round($g->whereNotIn('status', [ReservationStatus::CANCELLED])->sum('total_amount')),
            ])->values(),
            'by_status' => $rows->groupBy('status')->map(fn ($g, $status) => ['status' => $status, 'count' => $g->count()])->values(),
            'daily' => array_values($daily),
        ];
    }

    public function payments(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = Payment::query()->whereBetween('paid_at', [$from->startOfDay(), $to->endOfDay()])->get();

        $in = $rows->whereIn('type', ['deposit', 'payment']);
        $refunds = $rows->where('type', 'refund');

        return [
            'collected' => Money::round($in->sum('amount')),
            'refunded' => Money::round($refunds->sum('amount')),
            'net' => Money::round($in->sum('amount') - $refunds->sum('amount')),
            'count' => $in->count(),
            'by_method' => $rows->groupBy('method')->map(fn ($g, $m) => [
                'method' => $m,
                'collected' => Money::round($g->whereIn('type', ['deposit', 'payment'])->sum('amount')),
                'refunded' => Money::round($g->where('type', 'refund')->sum('amount')),
                'count' => $g->count(),
            ])->values(),
            'by_type' => $rows->groupBy('type')->map(fn ($g, $t) => ['type' => $t, 'amount' => Money::round($g->sum('amount')), 'count' => $g->count()])->values(),
        ];
    }

    public function outstanding(): array
    {
        $open = Invoice::query()->with('guest:id,full_name')
            ->whereIn('status', InvoiceStatus::OPEN)
            ->where('balance_due', '>', 0)
            ->orderBy('due_date')
            ->get();

        $buckets = ['current' => 0.0, '1_30' => 0.0, '31_60' => 0.0, '60_plus' => 0.0];
        foreach ($open as $inv) {
            $late = $inv->due_date ? (int) $inv->due_date->diffInDays(today(), false) : 0;
            $key = match (true) {
                $late <= 0 => 'current',
                $late <= 30 => '1_30',
                $late <= 60 => '31_60',
                default => '60_plus',
            };
            $buckets[$key] += (float) $inv->balance_due;
        }

        return [
            'total' => Money::round($open->sum('balance_due')),
            'count' => $open->count(),
            'aging' => array_map(fn ($v) => Money::round($v), $buckets),
            'invoices' => $open->take(25)->map(fn (Invoice $i) => [
                'id' => $i->id,
                'number' => $i->number,
                'guest' => $i->guest?->full_name,
                'status' => $i->status,
                'total_amount' => (float) $i->total_amount,
                'balance_due' => (float) $i->balance_due,
                'due_date' => $i->due_date?->toDateString(),
                'days_overdue' => $i->due_date ? max(0, (int) $i->due_date->diffInDays(today(), false)) : 0,
            ])->values(),
        ];
    }

    public function maintenanceCosts(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = MaintenanceRequest::query()
            ->whereNotNull('completed_at')
            ->whereBetween('completed_at', [$from->startOfDay(), $to->endOfDay()])
            ->get(['category', 'parts_cost', 'labor_cost']);

        return [
            'total' => Money::round($rows->sum(fn ($r) => (float) $r->parts_cost + (float) $r->labor_cost)),
            'count' => $rows->count(),
            'by_category' => $rows->groupBy('category')->map(fn ($g, $c) => [
                'category' => $c,
                'count' => $g->count(),
                'cost' => Money::round($g->sum(fn ($r) => (float) $r->parts_cost + (float) $r->labor_cost)),
            ])->values(),
        ];
    }
}
