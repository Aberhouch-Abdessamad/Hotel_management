<?php

namespace App\Http\Requests;

use App\Models\PricingRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PricingRuleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'type' => ['required', Rule::in(PricingRule::TYPES)],
            'room_type_id' => ['nullable', 'integer', 'exists:room_types,id'],
            'start_date' => ['nullable', 'date_format:Y-m-d', 'required_if:type,seasonal,special_date'],
            'end_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date', 'required_if:type,seasonal,special_date'],
            'days_of_week' => ['nullable', 'array', 'required_if:type,weekend'],
            'days_of_week.*' => ['integer', 'between:1,7'],
            'min_occupancy' => ['nullable', 'integer', 'between:1,100', 'required_if:type,occupancy'],
            'adjustment_type' => ['required', 'in:percent,fixed'],
            'adjustment_value' => ['required', 'numeric', 'between:-90,500', 'not_in:0'],
            'priority' => ['nullable', 'integer', 'between:1,1000'],
            'is_active' => ['boolean'],
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($v) {
            if ($this->input('adjustment_type') === 'fixed' && abs((float) $this->input('adjustment_value')) > 5000) {
                $v->errors()->add('adjustment_value', 'Fixed adjustments are limited to ±5,000 per night.');
            }
        });
    }
}
