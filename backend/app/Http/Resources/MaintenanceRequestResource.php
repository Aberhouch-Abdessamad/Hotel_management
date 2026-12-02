<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class MaintenanceRequestResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'title' => $this->title,
            'description' => $this->description,
            'category' => $this->category,
            'priority' => $this->priority,
            'status' => $this->status,
            'blocks_room' => $this->blocks_room,
            'location' => $this->location,
            'room' => $this->whenLoaded('room', fn () => $this->room ? ['id' => $this->room->id, 'number' => $this->room->number, 'floor' => $this->room->floor, 'status' => $this->room->status] : null),
            'reporter' => $this->whenLoaded('reporter', fn () => $this->reporter?->name),
            'assignee' => $this->whenLoaded('assignee', fn () => $this->assignee ? ['id' => $this->assignee->id, 'name' => $this->assignee->name] : null),
            'verifier' => $this->whenLoaded('verifier', fn () => $this->verifier?->name),
            'resolution_notes' => $this->resolution_notes,
            'parts_cost' => (float) $this->parts_cost,
            'labor_cost' => (float) $this->labor_cost,
            'total_cost' => $this->totalCost(),
            'housekeeping_task_id' => $this->housekeeping_task_id,
            'assigned_at' => $this->assigned_at?->toIso8601String(),
            'started_at' => $this->started_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'verified_at' => $this->verified_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
