<?php

namespace App\Services\Analytics;

use App\Http\Resources\ActivityLogResource;
use App\Models\ActivityLog;
use App\Models\HousekeepingTask;
use App\Models\Invoice;
use App\Models\MaintenanceRequest;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\User;
use App\Services\Pricing\PricingService;
use App\Support\HotelSettings;
use App\Support\InvoiceStatus;
use App\Support\Money;
use App\Support\ReservationStatus as RS;
use App\Support\RoomStatus;
use App\Support\TaskStatus;
use Carbon\CarbonImmutable;

/**
 * Command Center snapshot — every number is a live query, and sections
 * are included only when the viewer holds the matching permission.
 */
class DashboardService
{
    public function __construct(
        private readonly ReportService $reports,
        private readonly PricingService $pricing,
    ) {
    }

    public function snapshot(User $user): array
    {
        $today = CarbonImmutable::today();

        $statusCounts = Room::query()->where('is_active', true)
            ->selectRaw('status, COUNT(*) as c')->groupBy('status')->pluck('c', 'status');
        $total = (int) $statusCounts->sum();
        $byStatus = [];
        foreach (RoomStatus::all() as $s) {
            $byStatus[$s] = (int) ($statusCounts[$s] ?? 0);
        }
        $sellable = $total - $byStatus[RoomStatus::MAINTENANCE];

        $data = [
            'generated_at' => now()->toIso8601String(),
            'hotel' => ['name' => HotelSettings::get('hotel_name'), 'currency' => HotelSettings::get('currency')],
            'rooms' => [
                'total' => $total,
                'by_status' => $byStatus,
                'occupancy_rate' => $total ? round($byStatus[RoomStatus::OCCUPIED] / $total * 100, 1) : 0,
                'sellable' => $sellable,
            ],
        ];

        if ($user->can('reservations.view') || $user->can('frontdesk.checkin')) {
            $arrivals = Reservation::query()->with(['guest:id,full_name', 'rooms.room:id,number,status'])
                ->whereIn('status', [RS::PENDING, RS::CONFIRMED, RS::CHECKED_IN])
                ->whereDate('check_in_date', $today)->orderBy('status')->get();
            $departures = Reservation::query()->with(['guest:id,full_name', 'rooms.room:id,number,status'])
                ->whereIn('status', [RS::CHECKED_IN, RS::CHECKED_OUT])
                ->whereDate('check_out_date', $today)->get();

            $mapRes = fn (Reservation $r) => [
                'id' => $r->id,
                'reference' => $r->reference,
                'guest' => $r->guest?->full_name,
                'status' => $r->status,
                'rooms' => $r->rooms->map(fn ($l) => ['number' => $l->room?->number, 'status' => $l->room?->status])->values(),
            ];

            $data['arrivals'] = [
                'expected' => $arrivals->count(),
                'checked_in' => $arrivals->where('status', RS::CHECKED_IN)->count(),
                'items' => $arrivals->whereIn('status', [RS::PENDING, RS::CONFIRMED])->take(8)->map($mapRes)->values(),
            ];
            $data['departures'] = [
                'expected' => $departures->count(),
                'checked_out' => $departures->where('status', RS::CHECKED_OUT)->count(),
                'items' => $departures->where('status', RS::CHECKED_IN)->take(8)->map($mapRes)->values(),
            ];
            $data['reservations'] = [
                'active' => Reservation::query()->whereIn('status', RS::BLOCKING)->count(),
                'pending' => Reservation::query()->where('status', RS::PENDING)->count(),
                'in_house' => Reservation::query()->where('status', RS::CHECKED_IN)->count(),
                'created_today' => Reservation::query()->whereDate('created_at', $today)->count(),
            ];

            // On-the-books occupancy for the next 14 nights.
            $occ = $this->pricing->occupancyByDate($today, $today->addDays(14));
            $data['forecast'] = collect($occ)->map(fn ($v, $d) => ['date' => $d, 'occupancy' => $v])->values();
        }

        if ($user->can('billing.view') || $user->can('reports.view')) {
            $monthStart = $today->startOfMonth();
            $series = $this->reports->accrualRevenue($today->subDays(13), $today);
            $trend = [];
            for ($d = $today->subDays(13); $d->lte($today); $d = $d->addDay()) {
                $trend[] = ['date' => $d->toDateString(), 'revenue' => $series[$d->toDateString()]['total'] ?? 0];
            }
            $mtd = $this->reports->performance($monthStart, $today)['summary'];

            $open = Invoice::query()->whereIn('status', InvoiceStatus::OPEN)->where('balance_due', '>', 0);
            $data['revenue'] = [
                'today' => $trend[count($trend) - 1]['revenue'],
                'month_to_date' => $mtd['total_revenue'],
                'room_revenue_mtd' => $mtd['room_revenue'],
                'adr_mtd' => $mtd['adr'],
                'revpar_mtd' => $mtd['revpar'],
                'occupancy_mtd' => $mtd['occupancy'],
                'collected_today' => Money::round(
                    Payment::query()->whereDate('paid_at', $today)->whereIn('type', ['deposit', 'payment'])->sum('amount')
                    - Payment::query()->whereDate('paid_at', $today)->where('type', 'refund')->sum('amount')
                ),
                'trend' => $trend,
            ];
            $data['payments'] = [
                'open_invoices' => (clone $open)->count(),
                'outstanding' => Money::round((clone $open)->sum('balance_due')),
                'overdue' => Invoice::query()->where('status', InvoiceStatus::OVERDUE)->count(),
                'in_house_balance' => Money::round(Invoice::query()->where('status', InvoiceStatus::DRAFT)
                    ->whereHas('reservation', fn ($q) => $q->where('status', RS::CHECKED_IN))->sum('balance_due')),
            ];
        }

        if ($user->can('housekeeping.view') || $user->can('housekeeping.execute')) {
            $tasks = HousekeepingTask::query()->whereIn('status', [...TaskStatus::HK_OPEN, TaskStatus::HK_COMPLETED])
                ->when(! $user->can('housekeeping.view'), fn ($q) => $q->where('assigned_to', $user->id));
            $data['housekeeping'] = [
                'pending' => (clone $tasks)->where('status', TaskStatus::HK_PENDING)->count(),
                'assigned' => (clone $tasks)->where('status', TaskStatus::HK_ASSIGNED)->count(),
                'in_progress' => (clone $tasks)->where('status', TaskStatus::HK_IN_PROGRESS)->count(),
                'awaiting_inspection' => (clone $tasks)->where('status', TaskStatus::HK_COMPLETED)->count(),
                'urgent' => (clone $tasks)->where('priority', 'urgent')->whereIn('status', TaskStatus::HK_OPEN)->count(),
                'completed_today' => HousekeepingTask::query()->whereDate('completed_at', $today)->count(),
            ];
        }

        if ($user->can('maintenance.view') || $user->can('maintenance.execute')) {
            $active = MaintenanceRequest::query()->whereIn('status', TaskStatus::MT_ACTIVE);
            $data['maintenance'] = [
                'open' => (clone $active)->count(),
                'urgent' => (clone $active)->whereIn('priority', ['urgent', 'high'])->count(),
                'rooms_blocked' => (clone $active)->where('blocks_room', true)->distinct('room_id')->count('room_id'),
                'awaiting_verification' => MaintenanceRequest::query()->where('status', TaskStatus::MT_COMPLETED)->count(),
            ];
        }

        $data['alerts'] = $this->alerts($user, $today);

        if ($user->can('activity.view') || $user->can('dashboard.view')) {
            $logs = ActivityLog::query()->with('user')->latest('created_at')->latest('id')
                ->when(! $user->can('activity.view'), fn ($q) => $q->where(function ($w) {
                    $w->where('event', 'like', 'rooms.%')->orWhere('event', 'like', 'housekeeping.%')
                        ->orWhere('event', 'like', 'frontdesk.%')->orWhere('event', 'like', 'maintenance.%');
                }))
                ->limit(12)->get();
            $canSeeGuests = $user->can('guests.view');
            $data['activity'] = array_map(
                function ($row) use ($canSeeGuests) {
                    // Staff without guest access never see guest names in the feed.
                    if (! $canSeeGuests && is_array($row['properties'] ?? null)) {
                        unset($row['properties']['guest']);
                    }

                    return array_diff_key($row, ['ip_address' => true]);
                },
                ActivityLogResource::collection($logs)->resolve(),
            );
        }

        return $data;
    }

    /** Actionable operational exceptions, most severe first. */
    private function alerts(User $user, CarbonImmutable $today): array
    {
        $alerts = [];

        if ($user->can('frontdesk.checkin') || $user->can('housekeeping.view')) {
            $notReady = ReservationRoom::query()->with(['room:id,number,status', 'reservation:id,reference,status'])
                ->where('is_blocking', true)->whereDate('check_in_date', $today)
                ->whereHas('reservation', fn ($q) => $q->whereIn('status', [RS::PENDING, RS::CONFIRMED]))
                ->whereHas('room', fn ($q) => $q->whereNotIn('status', [RoomStatus::AVAILABLE, RoomStatus::RESERVED]))
                ->get();
            foreach ($notReady as $l) {
                $alerts[] = ['level' => 'danger', 'type' => 'room_not_ready', 'title' => "Room {$l->room->number} not ready for arrival",
                    'message' => $l->reservation->reference.' arrives today. The room is '.strtolower(RoomStatus::label($l->room->status)).'.', 'action_url' => '/housekeeping'];
            }

            $lateDepartures = Reservation::query()->where('status', RS::CHECKED_IN)->whereDate('check_out_date', '<', $today)->count();
            $checkoutTime = (string) HotelSettings::get('check_out_time');
            $dueNow = now()->format('H:i') > $checkoutTime
                ? Reservation::query()->where('status', RS::CHECKED_IN)->whereDate('check_out_date', $today)->count() : 0;
            if ($lateDepartures + $dueNow) {
                $alerts[] = ['level' => 'warning', 'type' => 'late_departures', 'title' => ($lateDepartures + $dueNow).' guest(s) past check-out time',
                    'message' => 'Departures not yet processed after '.$checkoutTime.'.', 'action_url' => '/front-desk'];
            }

            $unconfirmed = Reservation::query()->where('status', RS::PENDING)
                ->whereBetween('check_in_date', [$today->toDateString(), $today->addDays(2)->toDateString()])->count();
            if ($unconfirmed) {
                $alerts[] = ['level' => 'warning', 'type' => 'unconfirmed', 'title' => "{$unconfirmed} pending reservation(s) arriving within 48h",
                    'message' => 'Confirm or release the held rooms.', 'action_url' => '/reservations?status=pending'];
            }
        }

        if ($user->can('billing.view')) {
            $overdue = Invoice::query()->where('status', InvoiceStatus::OVERDUE);
            if ($n = (clone $overdue)->count()) {
                $alerts[] = ['level' => 'danger', 'type' => 'overdue_invoices', 'title' => "{$n} overdue invoice(s)",
                    'message' => number_format((float) (clone $overdue)->sum('balance_due'), 2).' is past its due date.', 'action_url' => '/billing?status=overdue'];
            }

            $depositsDue = Reservation::query()->with('payments')->where('status', RS::CONFIRMED)
                ->whereBetween('check_in_date', [$today->toDateString(), $today->addDays(7)->toDateString()])
                ->where('deposit_required', '>', 0)->get()
                ->filter(fn (Reservation $r) => $r->netPaid() + 0.01 < (float) $r->deposit_required)->count();
            if ($depositsDue) {
                $alerts[] = ['level' => 'info', 'type' => 'deposits_due', 'title' => "{$depositsDue} upcoming arrival(s) without full deposit",
                    'message' => 'Arrivals in the next 7 days with deposit outstanding.', 'action_url' => '/reservations'];
            }
        }

        if ($user->can('maintenance.view') || $user->can('maintenance.execute')) {
            $urgent = MaintenanceRequest::query()->whereIn('status', [TaskStatus::MT_OPEN, TaskStatus::MT_ASSIGNED])->where('priority', 'urgent')->count();
            if ($urgent) {
                $alerts[] = ['level' => 'danger', 'type' => 'urgent_maintenance', 'title' => "{$urgent} urgent maintenance request(s) not started",
                    'message' => 'Assign a technician.', 'action_url' => '/maintenance'];
            }
        }

        if ($user->can('housekeeping.view')) {
            $unassigned = HousekeepingTask::query()->where('status', TaskStatus::HK_PENDING)->whereIn('priority', ['urgent', 'high'])->count();
            if ($unassigned) {
                $alerts[] = ['level' => 'warning', 'type' => 'unassigned_tasks', 'title' => "{$unassigned} high-priority cleaning task(s) unassigned",
                    'message' => 'Rooms are waiting on turnover.', 'action_url' => '/housekeeping'];
            }
        }

        $rank = ['danger' => 0, 'warning' => 1, 'info' => 2];
        usort($alerts, fn ($a, $b) => $rank[$a['level']] <=> $rank[$b['level']]);

        return $alerts;
    }
}
