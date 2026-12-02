<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

class StoreRoomTypeRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:80', 'unique:room_types,name'],
            'description' => ['nullable', 'string', 'max:2000'],
            'base_occupancy' => ['required', 'integer', 'min:1', 'max:20'],
            'max_occupancy' => ['required', 'integer', 'gte:base_occupancy', 'max:20'],
            'base_price' => ['required', 'numeric', 'min:0', 'max:99999999.99'],
            'size_sqm' => ['nullable', 'integer', 'min:5', 'max:2000'],
            'bed_configuration' => ['nullable', 'string', 'max:120'],
            'color_hex' => ['nullable', 'string', 'regex:/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/'],
            'is_active' => ['required', 'boolean'],
            'amenities' => ['array'],
            'amenities.*' => ['integer', 'exists:amenities,id'],
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'slug' => isset($this->name) ? Str::slug($this->input('name')) : null,
        ]);
    }
}
