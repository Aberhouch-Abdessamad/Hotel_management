<?php

namespace App\Http\Requests;

use App\Models\Reservation;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateReservationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'check_in' => ['sometimes', 'date_format:Y-m-d'],
            'check_out' => ['sometimes', 'date_format:Y-m-d'],
            'room_ids' => ['sometimes', 'array', 'min:1', 'max:10'],
            'room_ids.*' => ['integer', 'distinct', 'exists:rooms,id'],
            'adults' => ['sometimes', 'integer', 'min:1', 'max:20'],
            'children' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'source' => ['sometimes', Rule::in(Reservation::SOURCES)],
            'special_requests' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'discount_code' => ['sometimes', 'nullable', 'string', 'max:40'],
            'manual_discount' => ['sometimes', 'nullable', 'array'],
            'manual_discount.type' => ['required_with:manual_discount', 'in:percent,fixed'],
            'manual_discount.value' => ['required_with:manual_discount', 'numeric', 'min:0'],
            'reason' => ['nullable', 'string', 'max:300'],
        ];
    }
}
