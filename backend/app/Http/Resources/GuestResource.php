<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class GuestResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'full_name' => $this->full_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'id_type' => $this->id_type,
            'id_number' => $this->id_number,
            'nationality' => $this->nationality,
            'date_of_birth' => optional($this->date_of_birth)?->format('Y-m-d'),
            'reservations_count' => $this->whenCounted('reservations'),
            'notes_list' => GuestNoteResource::collection($this->whenLoaded('notes')),
            'created_at' => optional($this->created_at)?->toIso8601String(),
        ];
    }
}
