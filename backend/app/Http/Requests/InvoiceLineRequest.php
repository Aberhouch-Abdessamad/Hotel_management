<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class InvoiceLineRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'type' => ['required', 'in:fee,adjustment'],
            'description' => ['required', 'string', 'max:255'],
            'quantity' => ['nullable', 'numeric', 'min:0.01', 'max:999'],
            'unit_price' => ['required', 'numeric', 'between:-100000,100000', 'not_in:0'],
            'service_date' => ['nullable', 'date_format:Y-m-d'],
            'reason' => ['required', 'string', 'min:3', 'max:300'],
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($v) {
            if ($this->input('type') === 'fee' && (float) $this->input('unit_price') < 0) {
                $v->errors()->add('unit_price', 'Fees must be positive; use an adjustment for credits.');
            }
        });
    }
}
