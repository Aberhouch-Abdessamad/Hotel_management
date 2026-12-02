<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PricingRuleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'type' => $this->type,
            'room_type' => $this->whenLoaded('roomType', fn () => $this->roomType ? ['id' => $this->roomType->id, 'name' => $this->roomType->name] : null),
            'room_type_id' => $this->room_type_id,
            'start_date' => $this->start_date?->toDateString(),
            'end_date' => $this->end_date?->toDateString(),
            'days_of_week' => $this->days_of_week,
            'min_occupancy' => $this->min_occupancy,
            'adjustment_type' => $this->adjustment_type,
            'adjustment_value' => (float) $this->adjustment_value,
            'priority' => $this->priority,
            'is_active' => $this->is_active,
        ];
    }
}
