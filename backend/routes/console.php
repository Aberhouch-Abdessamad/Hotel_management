<?php

use App\Models\Reservation;
use App\Models\ReservationRoom;
use App\Services\Billing\BillingService;
use App\Services\Notifications\Notifier;
use App\Services\Reservations\ReservationService;
use App\Services\Rooms\RoomStatusService;
use App\Support\HotelSettings;
use App\Support\ReservationStatus;
use App\Support\RoomStatus;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

/*
|--------------------------------------------------------------------------
| LUXORA automation (run `php artisan schedule:work` in development, or
| the standard `* * * * * php artisan schedule:run` cron in production)
|--------------------------------------------------------------------------
*/

Artisan::command('luxora:night-audit', function (ReservationService $reservations, BillingService $billing) {
    $grace = (int) HotelSettings::get('no_show_grace_days');
    $cutoff = today()->subDays($grace);

    // 1. Confirmed/pending arrivals past the grace window → No Show (releases rooms).
    $noShows = Reservation::query()
        ->whereIn('status', [ReservationStatus::CONFIRMED, ReservationStatus::PENDING])
        ->whereDate('check_in_date', '<', $cutoff)
        ->get();
    foreach ($noShows as $r) {
        if ($r->status === ReservationStatus::PENDING) {
            $reservations->cancel($r, 'Unconfirmed hold expired (night audit)', null);
        } else {
            $reservations->markNoShow($r, null, 'Automatic no-show (night audit)');
        }
    }

    // 2. Overdue receivables.
    $overdue = $billing->markOverdue();

    $this->info("No-shows/expired: {$noShows->count()} · invoices overdue: {$overdue}");
})->purpose('Daily close: no-shows, expired holds and overdue invoices');

Artisan::command('luxora:morning-prep', function (RoomStatusService $rooms) {
    // Hold clean rooms for today's confirmed arrivals.
    $held = 0;
    ReservationRoom::query()->with(['room', 'reservation'])
        ->where('is_blocking', true)
        ->whereDate('check_in_date', today())
        ->whereHas('reservation', fn ($q) => $q->where('status', ReservationStatus::CONFIRMED))
        ->get()
        ->each(function ($line) use ($rooms, &$held) {
            if ($line->room?->status === RoomStatus::AVAILABLE) {
                $rooms->transition($line->room, RoomStatus::RESERVED, 'Arrival today · '.$line->reservation->reference);
                $held++;
            }
        });

    // Remind the desk of today's departures.
    $departures = Reservation::query()->where('status', ReservationStatus::CHECKED_IN)->whereDate('check_out_date', today())->count();
    if ($departures) {
        Notifier::toPermission('frontdesk.checkout', 'frontdesk.departures', "{$departures} departure(s) today", 'Check-out by '.HotelSettings::get('check_out_time').'.', 'info', [], '/front-desk');
    }

    $this->info("Rooms held: {$held} · departures today: {$departures}");
})->purpose('Morning: hold rooms for arrivals, notify departures');

Artisan::command('luxora:departure-reminder', function () {
    $late = Reservation::query()->where('status', ReservationStatus::CHECKED_IN)->whereDate('check_out_date', '<=', today())->count();
    if ($late) {
        Notifier::toPermission('frontdesk.checkout', 'frontdesk.late_departures', "{$late} guest(s) past check-out time", 'Process departures or extend the stays.', 'warning', [], '/front-desk');
    }
})->purpose('Alert reception about departures not processed after check-out time');

Schedule::command('luxora:night-audit')->dailyAt('02:00')->withoutOverlapping();
Schedule::command('luxora:morning-prep')->dailyAt('06:00')->withoutOverlapping();
Schedule::command('luxora:departure-reminder')->dailyAt('11:30');
Schedule::command('model:prune')->daily();
