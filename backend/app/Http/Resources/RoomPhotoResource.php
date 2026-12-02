<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RoomPhotoResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'url' => \Illuminate\Support\Facades\Storage::disk('public')->url($this->path),
            'caption' => $this->caption,
            'sort_order' => $this->sort_order,
        ];
    }
}
