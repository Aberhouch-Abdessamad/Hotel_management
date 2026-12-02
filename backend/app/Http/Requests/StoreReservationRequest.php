<?php

namespace App\Http\Requests;

use App\Models\Payment;
use App\Models\Reservation;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreReservationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'guest_id' => ['nullable', 'integer', 'exists:guests,id'],
            'guest' => ['required_without:guest_id', 'array'],
            'guest.full_name' => ['required_without:guest_id', 'string', 'max:160'],
            'guest.email' => ['nullable', 'email', 'max:191'],
            'guest.phone' => ['nullable', 'string', 'max:30'],
            'guest.nationality' => ['nullable', 'string', 'max:60'],
            'guest.id_type' => ['nullable', Rule::in(['passport', 'national_id', 'drivers_license', 'other'])],
            'guest.id_number' => ['nullable', 'string', 'max:60'],
            'check_in' => ['required', 'date_format:Y-m-d'],
            'check_out' => ['required', 'date_format:Y-m-d', 'after:check_in'],
            'room_ids' => ['required', 'array', 'min:1', 'max:10'],
            'room_ids.*' => ['integer', 'distinct', 'exists:rooms,id'],
            'adults' => ['required', 'integer', 'min:1', 'max:20'],
            'children' => ['nullable', 'integer', 'min:0', 'max:20'],
            'source' => ['nullable', Rule::in(Reservation::SOURCES)],
            'special_requests' => ['nullable', 'string', 'max:2000'],
            'discount_code' => ['nullable', 'string', 'max:40'],
            'manual_discount' => ['nullable', 'array'],
            'manual_discount.type' => ['required_with:manual_discount', 'in:percent,fixed'],
            'manual_discount.value' => ['required_with:manual_discount', 'numeric', 'min:0', 'max:100000'],
            'confirm' => ['boolean'],
            'deposit' => ['nullable', 'array'],
            'deposit.amount' => ['nullable', 'numeric', 'min:0.01', 'max:1000000'],
            'deposit.method' => ['required_with:deposit.amount', Rule::in(Payment::METHODS)],
            'deposit.reference' => ['nullable', 'string', 'max:120'],
        ];
    }

    public function payload(): array
    {
        $data = $this->validated();
        if (! empty($data['deposit']['amount']) && $this->header('Idempotency-Key')) {
            $data['deposit']['idempotency_key'] = 'dep:'.$this->header('Idempotency-Key');
        }

        return $data;
    }
}
