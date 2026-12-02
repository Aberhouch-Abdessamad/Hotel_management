<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class MoveReservationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'reservation_room_id' => ['required', 'integer'],
            'room_id' => ['required', 'integer', 'exists:rooms,id'],
            'check_in' => ['nullable', 'date_format:Y-m-d'],
        ];
    }
}
