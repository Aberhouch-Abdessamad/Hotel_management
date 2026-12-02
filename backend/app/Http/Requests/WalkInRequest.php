<?php

namespace App\Http\Requests;

use App\Models\Payment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class WalkInRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('reservations.manage');
    }

    public function rules(): array
    {
        return [
            'guest_id' => ['nullable', 'integer', 'exists:guests,id'],
            'guest' => ['required', 'array'],
            'guest.full_name' => ['required_without:guest_id', 'nullable', 'string', 'max:160'],
            'guest.email' => ['nullable', 'email', 'max:191'],
            'guest.phone' => ['nullable', 'string', 'max:30'],
            'guest.nationality' => ['nullable', 'string', 'max:60'],
            'guest.id_type' => ['required', Rule::in(['passport', 'national_id', 'drivers_license', 'other'])],
            'guest.id_number' => ['required', 'string', 'max:60'],
            'check_out' => ['required', 'date_format:Y-m-d', 'after:today'],
            'room_ids' => ['required', 'array', 'min:1', 'max:5'],
            'room_ids.*' => ['integer', 'distinct', 'exists:rooms,id'],
            'adults' => ['required', 'integer', 'min:1', 'max:20'],
            'children' => ['nullable', 'integer', 'min:0', 'max:20'],
            'special_requests' => ['nullable', 'string', 'max:2000'],
            'deposit' => ['nullable', 'array'],
            'deposit.amount' => ['nullable', 'numeric', 'min:0.01'],
            'deposit.method' => ['required_with:deposit.amount', Rule::in(Payment::METHODS)],
            'deposit.reference' => ['nullable', 'string', 'max:120'],
        ];
    }
}
