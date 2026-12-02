<?php

namespace App\Services\Pricing;

use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\RoomType;
use App\Support\Money;
use App\Support\ReservationStatus;
use Carbon\CarbonImmutable;

/**
 * Rate calendar with transparent evidence.
 *
 * For each upcoming night: the rule-based rate the engine will charge,
 * the rules that produced it, on-the-books occupancy, and *historical*
 * context for the same weekday (realised occupancy and ADR over the
 * look-back window). The "suggested" rate is the rule-based rate; the
 * historical figures are shown beside it as evidence, never blended in
 * by an opaque formula. A hint is only emitted when the evidence is
 * unambiguous (sample size and a clear gap against the rule rate).
 */
class PricingInsightService
{
    public function __construct(private readonly PricingService $pricing)
    {
    }

    public function calendar(RoomType $type, CarbonImmutable $from, int $days = 30, int $lookbackDays = 120): array
    {
        $to = $from->addDays($days);
        $nightly = $this->pricing->nightlyRates($type, $from, $to);
        $typeRooms = max(1, Room::query()->where('is_active', true)->where('room_type_id', $type->id)->count());

        // Forward on-the-books for this room type.
        $forward = $this->typeNights($type, $from, $to, ReservationStatus::BLOCKING);

        // Historical (realised) by ISO weekday.
        $histFrom = $from->subDays($lookbackDays);
        $hist = $this->typeNights($type, $histFrom, $from, [ReservationStatus::CHECKED_IN, ReservationStatus::CHECKED_OUT]);
        $weekday = [];
        for ($d = $histFrom; $d->lt($from); $d = $d->addDay()) {
            $k = $d->dayOfWeekIso;
            $weekday[$k] ??= ['nights' => 0, 'sold' => 0, 'revenue' => 0.0];
            $weekday[$k]['nights']++;
            $weekday[$k]['sold'] += $hist[$d->toDateString()]['sold'] ?? 0;
            $weekday[$k]['revenue'] += $hist[$d->toDateString()]['revenue'] ?? 0;
        }

        $rows = array_map(function ($n) use ($forward, $weekday, $typeRooms, $type) {
            $date = CarbonImmutable::parse($n['date']);
            $w = $weekday[$date->dayOfWeekIso] ?? ['nights' => 0, 'sold' => 0, 'revenue' => 0];
            $histOcc = $w['nights'] ? round($w['sold'] / ($w['nights'] * $typeRooms) * 100, 1) : null;
            $histAdr = $w['sold'] ? Money::round($w['revenue'] / $w['sold']) : null;
            $otb = $forward[$n['date']]['sold'] ?? 0;

            $hint = null;
            if ($histAdr !== null && $w['sold'] >= 5) {
                $gap = ($n['rate'] - $histAdr) / max($histAdr, 1) * 100;
                if ($gap < -15 && $histOcc !== null && $histOcc >= 75) {
                    $hint = sprintf('Rule rate is %d%% below the realised %s ADR on busy %ss — consider a weekday/seasonal rule.', abs((int) $gap), $type->name, $date->format('l'));
                } elseif ($gap > 20 && $histOcc !== null && $histOcc < 40) {
                    $hint = sprintf('Rule rate is %d%% above realised ADR while %ss historically run at %s%% occupancy.', (int) $gap, $date->format('l'), $histOcc);
                }
            }

            return [
                'date' => $n['date'],
                'weekday' => $date->format('D'),
                'base_rate' => $n['base'],
                'suggested_rate' => $n['rate'],
                'rules' => $n['rules'],
                'hotel_occupancy_otb' => $n['occupancy'],
                'type_rooms_booked' => $otb,
                'type_occupancy_otb' => round($otb / $typeRooms * 100, 1),
                'historical_occupancy' => $histOcc,
                'historical_adr' => $histAdr,
                'historical_sample_nights' => $w['sold'],
                'hint' => $hint,
            ];
        }, $nightly);

        return [
            'room_type' => ['id' => $type->id, 'name' => $type->name, 'base_price' => (float) $type->base_price, 'rooms' => $typeRooms],
            'lookback_days' => $lookbackDays,
            'days' => $rows,
        ];
    }

    /** @return array<string, array{sold:int, revenue:float}> */
    private function typeNights(RoomType $type, CarbonImmutable $from, CarbonImmutable $to, array $statuses): array
    {
        $out = [];
        ReservationRoom::query()
            ->where('room_type_id', $type->id)
            ->whereHas('reservation', fn ($q) => $q->whereIn('status', $statuses))
            ->where('check_in_date', '<', $to->toDateString())
            ->where('check_out_date', '>', $from->toDateString())
            ->get(['nightly_rates'])
            ->each(function ($line) use (&$out, $from, $to) {
                foreach ($line->nightly_rates as $n) {
                    if ($n['date'] >= $from->toDateString() && $n['date'] < $to->toDateString()) {
                        $out[$n['date']]['sold'] = ($out[$n['date']]['sold'] ?? 0) + 1;
                        $out[$n['date']]['revenue'] = ($out[$n['date']]['revenue'] ?? 0) + (float) $n['rate'];
                    }
                }
            });

        return $out;
    }
}
