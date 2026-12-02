<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Laravel database notifications have a heterogeneous payload; expose
 * the standard LUXORA notification shape {type, title, message, ...}.
 */
class ServerNotificationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $data = $this->data;

        return [
            'id' => $this->id,
            'type' => $data['type'] ?? 'general',
            'title' => $data['title'] ?? 'Notification',
            'message' => $data['message'] ?? null,
            'level' => $data['level'] ?? 'info',
            'subject' => $data['subject'] ?? null,
            'action_url' => $data['action_url'] ?? null,
            'read_at' => optional($this->read_at)?->toIso8601String(),
            'created_at' => optional($this->created_at)?->toIso8601String(),
        ];
    }
}
