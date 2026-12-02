<?php

namespace App\Policies;

use App\Models\MaintenanceRequest;
use App\Models\User;
use App\Support\TaskStatus;

class MaintenanceRequestPolicy
{
    public function work(User $user, MaintenanceRequest $request): bool
    {
        if ($user->can('maintenance.manage')) {
            return true;
        }

        return $user->can('maintenance.execute')
            && ($request->assigned_to === $user->id || ($request->status === TaskStatus::MT_OPEN && $request->assigned_to === null));
    }

    public function verify(User $user, MaintenanceRequest $request): bool
    {
        return $user->can('maintenance.manage');
    }
}
