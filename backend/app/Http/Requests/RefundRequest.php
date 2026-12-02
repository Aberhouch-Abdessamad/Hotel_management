<?php

namespace App\Http\Requests;

use App\Models\Payment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RefundRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'min:0.01'],
            'method' => ['nullable', Rule::in(Payment::METHODS)],
            'reference' => ['nullable', 'string', 'max:120'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ];
    }

    public function payload(): array
    {
        return array_merge($this->validated(), [
            'idempotency_key' => $this->header('Idempotency-Key') ? 'rf:'.$this->header('Idempotency-Key') : null,
        ]);
    }
}
