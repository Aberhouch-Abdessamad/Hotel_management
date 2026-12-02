<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RoomTypeResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'description' => $this->description,
            'base_occupancy' => $this->base_occupancy,
            'max_occupancy' => $this->max_occupancy,
            'base_price' => $this->base_price !== null ? (float) $this->base_price : null,
            'size_sqm' => $this->size_sqm,
            'bed_configuration' => $this->bed_configuration,
            'color_hex' => $this->color_hex,
            'is_active' => $this->is_active,
            'amenities' => AmenityResource::collection($this->whenLoaded('amenities')),
            'photos' => RoomPhotoResource::collection($this->whenLoaded('photos')),
            'rooms_count' => $this->whenCounted('rooms'),
            'created_at' => optional($this->created_at)?->toIso8601String(),
        ];
    }
}
