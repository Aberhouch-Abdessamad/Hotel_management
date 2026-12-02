<?php

namespace App\Policies;

use App\Models\HousekeepingTask;
use App\Models\User;
use App\Support\TaskStatus;

/**
 * Supervisors (housekeeping.manage) act on any task; housekeepers
 * (housekeeping.execute) act on tasks assigned to them, and may pick up
 * unassigned pending ones.
 */
class HousekeepingTaskPolicy
{
    public function view(User $user, HousekeepingTask $task): bool
    {
        return $user->can('housekeeping.view') || $this->owns($user, $task) || $this->canPickUp($user, $task);
    }

    public function work(User $user, HousekeepingTask $task): bool
    {
        return $user->can('housekeeping.manage') || $this->owns($user, $task) || $this->canPickUp($user, $task);
    }

    public function inspect(User $user, HousekeepingTask $task): bool
    {
        return $user->can('housekeeping.manage');
    }

    private function owns(User $user, HousekeepingTask $task): bool
    {
        return $user->can('housekeeping.execute') && $task->assigned_to === $user->id;
    }

    private function canPickUp(User $user, HousekeepingTask $task): bool
    {
        return $user->can('housekeeping.execute') && $task->status === TaskStatus::HK_PENDING && $task->assigned_to === null;
    }
}
