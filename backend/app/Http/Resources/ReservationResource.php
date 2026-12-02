<?php

namespace App\Http\Resources;

use App\Support\ReservationStatus;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ReservationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $canBilling = $request->user()?->can('billing.view') || $request->user()?->can('reservations.manage');
        $paid = $this->relationLoaded('payments') ? $this->netPaid() : null;

        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'status' => $this->status,
            'status_label' => ReservationStatus::label($this->status),
            'source' => $this->source,
            'check_in_date' => $this->check_in_date?->toDateString(),
            'check_out_date' => $this->check_out_date?->toDateString(),
            'nights' => $this->nights(),
            'adults' => $this->adults,
            'children' => $this->children,
            'special_requests' => $this->special_requests,
            'guest' => $this->whenLoaded('guest', fn () => [
                'id' => $this->guest->id,
                'full_name' => $this->guest->full_name,
                'email' => $this->guest->email,
                'phone' => $this->guest->phone,
                'nationality' => $this->guest->nationality,
                'id_type' => $this->guest->id_type,
                'id_number' => $request->user()?->can('guests.view') ? $this->guest->id_number : null,
            ]),
            'rooms' => $this->whenLoaded('rooms', fn () => $this->rooms->map(fn ($l) => [
                'id' => $l->id,
                'room_id' => $l->room_id,
                'room_number' => $l->room?->number,
                'floor' => $l->room?->floor,
                'room_status' => $l->room?->status,
                'room_type_id' => $l->room_type_id,
                'room_type' => $l->roomType?->name,
                'color_hex' => $l->roomType?->color_hex,
                'check_in_date' => $l->check_in_date?->toDateString(),
                'check_out_date' => $l->check_out_date?->toDateString(),
                'nights' => $l->nights,
                'nightly_rates' => $canBilling ? $l->nightly_rates : null,
                'subtotal' => $canBilling ? (float) $l->subtotal : null,
                'is_blocking' => $l->is_blocking,
            ])->values()),
            'money' => $canBilling ? [
                'subtotal' => (float) $this->subtotal,
                'discount_code' => $this->whenLoaded('discount', fn () => $this->discount?->code),
                'discount_type' => $this->discount_type,
                'discount_value' => (float) $this->discount_value,
                'discount_amount' => (float) $this->discount_amount,
                'tax_rate' => (float) $this->tax_rate,
                'tax_amount' => (float) $this->tax_amount,
                'total_amount' => (float) $this->total_amount,
                'deposit_required' => (float) $this->deposit_required,
                'paid' => $paid,
                'balance' => $paid !== null ? round((float) $this->total_amount - $paid, 2) : null,
            ] : null,
            'invoice' => $this->whenLoaded('invoice', fn () => $this->invoice && $canBilling ? [
                'id' => $this->invoice->id,
                'number' => $this->invoice->number,
                'status' => $this->invoice->status,
                'total_amount' => (float) $this->invoice->total_amount,
                'balance_due' => (float) $this->invoice->balance_due,
            ] : null),
            'payments' => $this->when($canBilling && $this->relationLoaded('payments'), fn () => PaymentResource::collection($this->payments)),
            'history' => $this->whenLoaded('statusHistory', fn () => $this->statusHistory->map(fn ($h) => [
                'id' => $h->id,
                'from' => $h->from_status,
                'to' => $h->to_status,
                'note' => $h->note,
                'user' => $h->user?->name,
                'at' => $h->created_at?->toIso8601String(),
            ])->values()),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'confirmed_at' => $this->confirmed_at?->toIso8601String(),
            'checked_in_at' => $this->checked_in_at?->toIso8601String(),
            'checked_out_at' => $this->checked_out_at?->toIso8601String(),
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'cancellation_reason' => $this->cancellation_reason,
            'allowed_transitions' => ReservationStatus::transitions($this->status),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
