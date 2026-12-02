<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class HotelSettingsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'hotel_name' => ['sometimes', 'string', 'max:120'],
            'currency' => ['sometimes', 'string', 'size:3'],
            'tax_rate' => ['sometimes', 'numeric', 'between:0,50'],
            'deposit_percent' => ['sometimes', 'numeric', 'between:0,100'],
            'invoice_due_days' => ['sometimes', 'integer', 'between:0,120'],
            'check_in_time' => ['sometimes', 'date_format:H:i'],
            'check_out_time' => ['sometimes', 'date_format:H:i'],
            'require_inspection' => ['sometimes', 'boolean'],
            'no_show_grace_days' => ['sometimes', 'integer', 'between:0,7'],
        ];
    }
}
