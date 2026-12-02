<?php

use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

/*
|--------------------------------------------------------------------------
| LUXORA broadcast channels (Laravel Reverb)
|--------------------------------------------------------------------------
| - private-user.{id}      : per-user notifications & personal events
| - private-operations     : hotel-wide operational events (dashboard feed)
*/

Broadcast::channel('user.{id}', function (User $user, string $id) {
    return (string) $user->id === $id;
});

Broadcast::channel('operations', function (User $user) {
    return $user->is_active && $user->can('dashboard.view');
});
