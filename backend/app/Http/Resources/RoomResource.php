<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RoomResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number,
            'floor' => $this->floor,
            'status' => $this->status,
            'status_note' => $this->status_note,
            'status_changed_at' => optional($this->status_changed_at)?->toIso8601String(),
            'last_cleaned_at' => optional($this->last_cleaned_at)?->toIso8601String(),
            'description' => $this->description,
            'is_active' => $this->is_active,
            'room_type' => new RoomTypeResource($this->whenLoaded('roomType')),
            'created_at' => optional($this->created_at)?->toIso8601String(),
        ];
    }
}
