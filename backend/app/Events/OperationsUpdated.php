<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Lightweight "something changed" signal on the operations channel so the
 * Command Center, timeline and boards refetch live instead of polling.
 * Carries identifiers only — never guest or financial data.
 */
class OperationsUpdated implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets;

    public function __construct(public string $scope, public string $action, public array $ids = [])
    {
    }

    public function broadcastOn(): array
    {
        return [new PrivateChannel('operations')];
    }

    public function broadcastAs(): string
    {
        return 'operations.updated';
    }

    public function broadcastWith(): array
    {
        return ['scope' => $this->scope, 'action' => $this->action, 'ids' => $this->ids, 'at' => now()->toIso8601String()];
    }
}
