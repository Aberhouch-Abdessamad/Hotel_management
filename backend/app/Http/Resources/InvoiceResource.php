<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class InvoiceResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number,
            'status' => $this->status,
            'reservation' => $this->whenLoaded('reservation', fn () => $this->reservation ? [
                'id' => $this->reservation->id,
                'reference' => $this->reservation->reference,
                'status' => $this->reservation->status,
                'check_in_date' => $this->reservation->check_in_date?->toDateString(),
                'check_out_date' => $this->reservation->check_out_date?->toDateString(),
            ] : null),
            'guest' => $this->whenLoaded('guest', fn () => [
                'id' => $this->guest?->id,
                'full_name' => $this->guest?->full_name,
                'email' => $this->guest?->email,
            ]),
            'subtotal' => (float) $this->subtotal,
            'discount_amount' => (float) $this->discount_amount,
            'tax_rate' => (float) $this->tax_rate,
            'tax_amount' => (float) $this->tax_amount,
            'total_amount' => (float) $this->total_amount,
            'paid_amount' => (float) $this->paid_amount,
            'balance_due' => (float) $this->balance_due,
            'issued_at' => $this->issued_at?->toIso8601String(),
            'due_date' => $this->due_date?->toDateString(),
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'cancellation_reason' => $this->cancellation_reason,
            'notes' => $this->notes,
            'items' => $this->whenLoaded('items', fn () => $this->items->map(fn ($i) => [
                'id' => $i->id,
                'type' => $i->type,
                'description' => $i->description,
                'service_date' => $i->service_date?->toDateString(),
                'quantity' => (float) $i->quantity,
                'unit_price' => (float) $i->unit_price,
                'amount' => (float) $i->amount,
                'service_order_id' => $i->service_order_id,
            ])->values()),
            'payments' => PaymentResource::collection($this->whenLoaded('payments')),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
