<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class HousekeepingTaskResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'priority' => $this->priority,
            'status' => $this->status,
            'requires_inspection' => $this->requires_inspection,
            'scheduled_for' => $this->scheduled_for?->toDateString(),
            'room' => $this->whenLoaded('room', fn () => [
                'id' => $this->room->id,
                'number' => $this->room->number,
                'floor' => $this->room->floor,
                'status' => $this->room->status,
                'room_type' => $this->room->relationLoaded('roomType') ? $this->room->roomType?->name : null,
            ]),
            // Housekeepers see the room, never the guest behind it.
            'reservation_reference' => $this->when(
                $request->user()?->can('reservations.view') && $this->relationLoaded('reservation'),
                fn () => $this->reservation?->reference,
            ),
            'assignee' => $this->whenLoaded('assignee', fn () => $this->assignee ? ['id' => $this->assignee->id, 'name' => $this->assignee->name] : null),
            'inspector' => $this->whenLoaded('inspector', fn () => $this->inspector?->name),
            'inspection_failures' => $this->inspection_failures,
            'notes' => $this->notes,
            'assigned_at' => $this->assigned_at?->toIso8601String(),
            'started_at' => $this->started_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'inspected_at' => $this->inspected_at?->toIso8601String(),
            'duration_minutes' => $this->started_at && $this->completed_at ? (int) $this->started_at->diffInMinutes($this->completed_at) : null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
