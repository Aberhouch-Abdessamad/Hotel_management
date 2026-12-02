<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\DiscountRequest;
use App\Http\Requests\HotelSettingsRequest;
use App\Http\Requests\PricingRuleRequest;
use App\Http\Resources\DiscountResource;
use App\Http\Resources\PricingRuleResource;
use App\Models\Discount;
use App\Models\PricingRule;
use App\Models\RoomType;
use App\Services\Pricing\PricingInsightService;
use App\Support\AuditLogger;
use App\Support\HotelSettings;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Pricing configuration. Every change is audit-logged: rates are
 * financial data even though existing bookings keep their frozen prices.
 */
class PricingController extends Controller
{
    use ApiResponse;

    public function rules(): JsonResource
    {
        return PricingRuleResource::collection(PricingRule::query()->with('roomType')->orderBy('priority')->orderBy('id')->get());
    }

    public function storeRule(PricingRuleRequest $request): JsonResponse
    {
        $rule = PricingRule::create($this->ruleData($request));
        AuditLogger::record('pricing_rules', $rule->id, 'create', null, $rule->toArray(), null, $request->user());

        return $this->created(['data' => (new PricingRuleResource($rule->load('roomType')))->resolve()]);
    }

    public function updateRule(PricingRuleRequest $request, PricingRule $rule): PricingRuleResource
    {
        $before = $rule->toArray();
        $rule->update($this->ruleData($request));
        AuditLogger::record('pricing_rules', $rule->id, 'update', $before, $rule->fresh()->toArray(), null, $request->user());

        return new PricingRuleResource($rule->load('roomType'));
    }

    public function destroyRule(Request $request, PricingRule $rule): JsonResponse
    {
        AuditLogger::record('pricing_rules', $rule->id, 'delete', $rule->toArray(), null, null, $request->user());
        $rule->delete();

        return $this->noContent();
    }

    private function ruleData(PricingRuleRequest $request): array
    {
        $data = $request->validated();
        $data['priority'] = $data['priority'] ?? 100;
        if ($data['type'] !== 'weekend') {
            $data['days_of_week'] = null;
        }
        if ($data['type'] !== 'occupancy') {
            $data['min_occupancy'] = null;
        }

        return $data;
    }

    public function discounts(): JsonResource
    {
        return DiscountResource::collection(Discount::query()->orderByDesc('is_active')->orderBy('code')->get());
    }

    public function storeDiscount(DiscountRequest $request): JsonResponse
    {
        $discount = Discount::create($request->validated() + ['min_nights' => $request->validated('min_nights') ?? 1]);
        AuditLogger::record('discounts', $discount->id, 'create', null, $discount->toArray(), null, $request->user());

        return $this->created(['data' => (new DiscountResource($discount))->resolve()]);
    }

    public function updateDiscount(DiscountRequest $request, Discount $discount): DiscountResource
    {
        $before = $discount->toArray();
        $discount->update($request->validated());
        AuditLogger::record('discounts', $discount->id, 'update', $before, $discount->fresh()->toArray(), null, $request->user());

        return new DiscountResource($discount);
    }

    public function destroyDiscount(Request $request, Discount $discount): JsonResponse
    {
        AuditLogger::record('discounts', $discount->id, 'delete', $discount->toArray(), null, null, $request->user());
        $discount->delete();

        return $this->noContent();
    }

    public function calendar(Request $request, PricingInsightService $insights): JsonResponse
    {
        $request->validate([
            'room_type_id' => ['required', 'integer', 'exists:room_types,id'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'days' => ['nullable', 'integer', 'between:7,90'],
        ]);

        return response()->json(['data' => $insights->calendar(
            RoomType::query()->findOrFail($request->integer('room_type_id')),
            CarbonImmutable::parse($request->input('from', today()->toDateString()))->startOfDay(),
            (int) $request->input('days', 30),
        )]);
    }

    public function settings(): JsonResponse
    {
        return response()->json(['data' => HotelSettings::all()]);
    }

    public function updateSettings(HotelSettingsRequest $request): JsonResponse
    {
        $before = HotelSettings::all();
        $after = HotelSettings::set($request->validated());
        AuditLogger::record('hotel_settings', 'property', 'update', $before, $after, null, $request->user());

        return response()->json(['data' => $after]);
    }
}
