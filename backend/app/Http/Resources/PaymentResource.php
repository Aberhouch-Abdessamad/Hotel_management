<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PaymentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reservation_id' => $this->reservation_id,
            'invoice_id' => $this->invoice_id,
            'type' => $this->type,
            'method' => $this->method,
            'amount' => (float) $this->amount,
            'signed_amount' => $this->signedAmount(),
            'reference' => $this->reference,
            'refunds_payment_id' => $this->refunds_payment_id,
            'notes' => $this->notes,
            'received_by' => $this->whenLoaded('receiver', fn () => $this->receiver?->name),
            'reservation_reference' => $this->whenLoaded('reservation', fn () => $this->reservation?->reference),
            'paid_at' => $this->paid_at?->toIso8601String(),
        ];
    }
}
