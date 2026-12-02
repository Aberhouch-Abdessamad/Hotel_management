<?php

namespace App\Events;

use App\Models\Room;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Hotel-wide operational event: every room status change streams to the
 * Command Center over the private `operations` channel.
 */
class RoomStatusChanged implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public Room $room)
    {
    }

    public function broadcastOn(): array
    {
        // Auth-gated by Broadcast::channel('operations') in channels.php.
        return [new PrivateChannel('operations')];
    }

    public function broadcastWith(): array
    {
        return [
            'room_id' => $this->room->id,
            'room_number' => $this->room->number,
            'status' => $this->room->status,
            'status_changed_at' => optional($this->room->status_changed_at)?->toIso8601String(),
        ];
    }

    public function broadcastAs(): string
    {
        return 'room.status.changed';
    }
}
