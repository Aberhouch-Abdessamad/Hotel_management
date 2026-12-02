<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class AvailabilityRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'check_in' => ['required', 'date_format:Y-m-d'],
            'check_out' => ['required', 'date_format:Y-m-d', 'after:check_in'],
            'room_type_id' => ['nullable', 'integer', 'exists:room_types,id'],
            'guests' => ['nullable', 'integer', 'min:1', 'max:20'],
            'exclude_reservation_id' => ['nullable', 'integer'],
        ];
    }
}
