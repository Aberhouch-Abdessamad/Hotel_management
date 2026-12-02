<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class GuestNoteResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category' => $this->category,
            'content' => $this->content,
            'created_by' => $this->whenLoaded('author', fn () => $this->author?->only(['id', 'name'])),
            'created_at' => optional($this->created_at)?->toIso8601String(),
        ];
    }
}
