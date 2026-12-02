<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateRoomRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $id = $this->route('room')?->id;

        return [
            'room_type_id' => ['required', 'integer', 'exists:room_types,id'],
            'number' => ['required', 'string', 'max:12', Rule::unique('rooms', 'number')->ignore($id)],
            'floor' => ['required', 'integer', 'min:0', 'max:60'],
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
