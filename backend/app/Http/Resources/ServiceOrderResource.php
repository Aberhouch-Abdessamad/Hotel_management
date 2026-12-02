<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ServiceOrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reservation_id' => $this->reservation_id,
            'reservation_reference' => $this->whenLoaded('reservation', fn () => $this->reservation?->reference),
            'guest' => $this->whenLoaded('reservation', fn () => $this->reservation?->guest?->full_name),
            'service' => $this->whenLoaded('service', fn () => ['id' => $this->service?->id, 'name' => $this->service?->name, 'category' => $this->service?->category]),
            'room_number' => $this->whenLoaded('room', fn () => $this->room?->number),
            'quantity' => $this->quantity,
            'unit_price' => (float) $this->unit_price,
            'total' => (float) $this->total,
            'status' => $this->status,
            'notes' => $this->notes,
            'ordered_by' => $this->whenLoaded('orderedBy', fn () => $this->orderedBy?->name),
            'delivered_at' => $this->delivered_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
