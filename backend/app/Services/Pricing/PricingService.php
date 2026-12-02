<?php

namespace App\Services\Pricing;

use App\Models\Discount;
use App\Models\PricingRule;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Models\RoomType;
use App\Support\HotelSettings;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Deterministic, explainable pricing.
 *
 * nightly rate = room type base price, then every matching active rule
 * applied in ascending priority (percent multiplies, fixed adds). Each
 * night returns the rules that fired so the UI can show *why* a price is
 * what it is. Nothing here is a prediction: occupancy rules read the
 * real on-the-books occupancy for that night.
 */
class PricingService
{
    /** @var array<string, float> memoised occupancy % per date */
    private array $occupancyCache = [];

    /**
     * @return list<array{date:string, base:float, rate:float, occupancy:float, rules:list<array{id:int,name:string,type:string,adjustment:string}>}>
     */
    public function nightlyRates(RoomType $type, CarbonImmutable $in, CarbonImmutable $out): array
    {
        $rules = $this->activeRulesFor($type, $in, $out);
        $occupancy = $this->occupancyByDate($in, $out);
        $base = (float) $type->base_price;
        $nights = [];

        foreach (CarbonPeriod::create($in, $out->subDay()) as $date) {
            $d = CarbonImmutable::instance($date);
            $key = $d->toDateString();
            $rate = $base;
            $applied = [];

            foreach ($rules as $rule) {
                if (! $this->ruleMatches($rule, $d, $occupancy[$key] ?? 0.0)) {
                    continue;
                }
                $value = (float) $rule->adjustment_value;
                $rate = $rule->adjustment_type === 'percent'
                    ? $rate * (1 + $value / 100)
                    : $rate + $value;
                $applied[] = [
                    'id' => $rule->id,
                    'name' => $rule->name,
                    'type' => $rule->type,
                    'adjustment' => ($value >= 0 ? '+' : '').rtrim(rtrim(number_format($value, 2, '.', ''), '0'), '.').($rule->adjustment_type === 'percent' ? '%' : ''),
                ];
            }

            $nights[] = [
                'date' => $key,
                'base' => Money::round($base),
                'rate' => Money::round(max($rate, 0)),
                'occupancy' => round($occupancy[$key] ?? 0.0, 1),
                'rules' => $applied,
            ];
        }

        return $nights;
    }

    /**
     * Full booking quote for a set of rooms.
     *
     * @param  Collection<int, Room>  $rooms
     * @param  array{type?:string, value?:float}|null  $manualDiscount
     */
    public function quote(Collection $rooms, CarbonImmutable $in, CarbonImmutable $out, ?string $discountCode = null, ?array $manualDiscount = null): array
    {
        $lines = [];
        $subtotal = 0.0;

        foreach ($rooms as $room) {
            $nightly = $this->nightlyRates($room->roomType, $in, $out);
            $roomSubtotal = Money::round(array_sum(array_column($nightly, 'rate')));
            $subtotal += $roomSubtotal;
            $lines[] = [
                'room_id' => $room->id,
                'room_number' => $room->number,
                'room_type_id' => $room->room_type_id,
                'room_type' => $room->roomType->name,
                'nights' => count($nightly),
                'nightly_rates' => $nightly,
                'subtotal' => $roomSubtotal,
            ];
        }

        $subtotal = Money::round($subtotal);
        $nights = (int) $in->diffInDays($out);

        [$discount, $discountType, $discountValue, $discountAmount] = $this->resolveDiscount(
            $subtotal, $nights, $in, $discountCode, $manualDiscount,
        );

        $taxRate = HotelSettings::taxRate();
        $taxable = Money::round($subtotal - $discountAmount);
        $tax = Money::percentOf($taxable, $taxRate);
        $total = Money::round($taxable + $tax);

        return [
            'check_in' => $in->toDateString(),
            'check_out' => $out->toDateString(),
            'nights' => $nights,
            'rooms' => $lines,
            'subtotal' => $subtotal,
            'discount' => $discount ? ['id' => $discount->id, 'code' => $discount->code, 'name' => $discount->name] : null,
            'discount_type' => $discountType,
            'discount_value' => $discountValue,
            'discount_amount' => $discountAmount,
            'tax_rate' => $taxRate,
            'tax_amount' => $tax,
            'total' => $total,
            'deposit_required' => Money::percentOf($total, (float) HotelSettings::get('deposit_percent')),
            'currency' => HotelSettings::get('currency'),
        ];
    }

    /**
     * @return array{0:?Discount,1:?string,2:float,3:float}
     */
    private function resolveDiscount(float $subtotal, int $nights, CarbonImmutable $in, ?string $code, ?array $manual): array
    {
        if ($code) {
            $discount = Discount::query()->whereRaw('UPPER(code) = ?', [strtoupper(trim($code))])->first();

            $error = match (true) {
                ! $discount || ! $discount->is_active => 'This discount code is not valid.',
                $discount->valid_from && $in->lt($discount->valid_from) => 'This discount is not valid for the selected arrival date.',
                $discount->valid_to && $in->gt($discount->valid_to) => 'This discount has expired for the selected arrival date.',
                $nights < $discount->min_nights => "This discount requires a minimum stay of {$discount->min_nights} nights.",
                $discount->max_uses !== null && $discount->times_used >= $discount->max_uses => 'This discount has reached its usage limit.',
                default => null,
            };

            if ($error) {
                throw ValidationException::withMessages(['discount_code' => [$error]]);
            }

            $amount = $discount->type === 'percent'
                ? Money::percentOf($subtotal, (float) $discount->value)
                : min(Money::round($discount->value), $subtotal);

            return [$discount, $discount->type, (float) $discount->value, $amount];
        }

        if ($manual && isset($manual['type'], $manual['value']) && (float) $manual['value'] > 0) {
            $value = (float) $manual['value'];
            if ($manual['type'] === 'percent' && $value > 100) {
                throw ValidationException::withMessages(['manual_discount.value' => ['A percentage discount cannot exceed 100%.']]);
            }
            $amount = $manual['type'] === 'percent'
                ? Money::percentOf($subtotal, $value)
                : min(Money::round($value), $subtotal);

            return [null, $manual['type'], $value, $amount];
        }

        return [null, null, 0.0, 0.0];
    }

    /** @return Collection<int, PricingRule> */
    private function activeRulesFor(RoomType $type, CarbonImmutable $in, CarbonImmutable $out): Collection
    {
        return PricingRule::query()
            ->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('room_type_id')->orWhere('room_type_id', $type->id))
            ->where(fn ($q) => $q->whereNull('start_date')->orWhere('start_date', '<', $out->toDateString()))
            ->where(fn ($q) => $q->whereNull('end_date')->orWhere('end_date', '>=', $in->toDateString()))
            ->orderBy('priority')
            ->orderBy('id')
            ->get();
    }

    private function ruleMatches(PricingRule $rule, CarbonImmutable $date, float $occupancy): bool
    {
        if ($rule->start_date && $date->lt(CarbonImmutable::parse($rule->start_date)->startOfDay())) {
            return false;
        }
        if ($rule->end_date && $date->gt(CarbonImmutable::parse($rule->end_date)->startOfDay())) {
            return false;
        }

        return match ($rule->type) {
            'seasonal', 'special_date' => true, // date window already checked
            'weekend' => in_array($date->dayOfWeekIso, array_map('intval', $rule->days_of_week ?: [5, 6]), true),
            'occupancy' => $occupancy >= (float) $rule->min_occupancy,
            default => false,
        };
    }

    /**
     * On-the-books occupancy % per night (blocking stays / active rooms).
     *
     * @return array<string, float>
     */
    public function occupancyByDate(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $cacheKey = $from->toDateString().'|'.$to->toDateString();
        if (isset($this->occupancyCache[$cacheKey])) {
            return $this->occupancyCache[$cacheKey];
        }

        $capacity = max(1, Room::query()->where('is_active', true)->count());
        $counts = [];
        foreach (CarbonPeriod::create($from, $to->subDay()) as $d) {
            $counts[$d->toDateString()] = 0;
        }

        ReservationRoom::query()
            ->where('is_blocking', true)
            ->where('check_in_date', '<', $to->toDateString())
            ->where('check_out_date', '>', $from->toDateString())
            ->get(['check_in_date', 'check_out_date'])
            ->each(function (ReservationRoom $rr) use (&$counts) {
                $start = CarbonImmutable::parse($rr->check_in_date);
                $end = CarbonImmutable::parse($rr->check_out_date);
                for ($d = $start; $d->lt($end); $d = $d->addDay()) {
                    $k = $d->toDateString();
                    if (isset($counts[$k])) {
                        $counts[$k]++;
                    }
                }
            });

        return $this->occupancyCache[$cacheKey] = array_map(
            fn (int $n) => round($n / $capacity * 100, 1),
            $counts,
        );
    }

    public function flushCache(): void
    {
        $this->occupancyCache = [];
    }
}
