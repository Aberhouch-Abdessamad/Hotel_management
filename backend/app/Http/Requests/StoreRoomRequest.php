<?php

namespace App\Http\Requests;

use App\Support\RoomStatus as Status;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRoomRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'room_type_id' => ['required', 'integer', 'exists:room_types,id'],
            'number' => ['required', 'string', 'max:12', 'unique:rooms,number'],
            'floor' => ['required', 'integer', 'min:0', 'max:60'],
            'status' => ['nullable', Rule::in(Status::all())],
            'status_note' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['required', 'boolean'],
        ];
    }

    public function validationData(): array
    {
        $data = parent::validationData();
        $data['number'] = isset($data['number']) ? trim(strtoupper((string) $data['number'])) : null;

        return $data;
    }
}
