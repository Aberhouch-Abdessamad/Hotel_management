<?php

namespace App\Http\Requests;

use App\Models\Payment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class CheckOutRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'payment' => ['nullable', 'array'],
            'payment.amount' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'payment.method' => ['required_with:payment.amount', Rule::in(Payment::METHODS)],
            'payment.reference' => ['nullable', 'string', 'max:120'],
            'settle_later' => ['boolean'],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    public function payload(): array
    {
        $data = $this->validated();
        if (! empty($data['payment']['amount']) && $this->header('Idempotency-Key')) {
            $data['payment']['idempotency_key'] = 'co:'.$this->header('Idempotency-Key');
        }

        return $data;
    }
}
