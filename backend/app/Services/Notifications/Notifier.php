<?php

namespace App\Services\Notifications;

use App\Events\OperationsUpdated;
use App\Models\User;
use App\Notifications\OperationalAlert;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Permission;
use Throwable;

/**
 * Routes operational alerts to every active user authorised for them.
 * Delivery is deferred until the surrounding DB transaction commits, so a
 * rolled-back booking never produces a phantom notification.
 */
class Notifier
{
    /**
     * @param  string|list<string>  $permissions  any-of
     */
    public static function toPermission(
        string|array $permissions,
        string $type,
        string $title,
        ?string $message = null,
        string $level = 'info',
        array $subject = [],
        ?string $actionUrl = null,
        ?int $exceptUserId = null,
    ): void {
        DB::afterCommit(function () use ($permissions, $type, $title, $message, $level, $subject, $actionUrl, $exceptUserId) {
            try {
                $perms = Permission::query()->whereIn('name', (array) $permissions)->pluck('name')->all();
                if (! $perms) {
                    return;
                }

                $users = User::query()
                    ->where('is_active', true)
                    ->where(function ($q) use ($perms) {
                        $q->permission($perms)->orWhereHas('roles', fn ($r) => $r->where('name', 'Super Admin'));
                    })
                    ->when($exceptUserId, fn ($q) => $q->where('id', '!=', $exceptUserId))
                    ->get();

                Notification::send($users, new OperationalAlert($type, $title, $message, $level, $subject, $actionUrl));
            } catch (Throwable $e) {
                report($e); // never fail the business operation on delivery
            }
        });
    }

    public static function toUser(?User $user, string $type, string $title, ?string $message = null, string $level = 'info', array $subject = [], ?string $actionUrl = null): void
    {
        if (! $user || ! $user->is_active) {
            return;
        }

        DB::afterCommit(function () use ($user, $type, $title, $message, $level, $subject, $actionUrl) {
            try {
                $user->notify(new OperationalAlert($type, $title, $message, $level, $subject, $actionUrl));
            } catch (Throwable $e) {
                report($e);
            }
        });
    }

    /** Live-refresh signal for open boards. */
    public static function operations(string $scope, string $action, array $ids = []): void
    {
        DB::afterCommit(function () use ($scope, $action, $ids) {
            try {
                broadcast(new OperationsUpdated($scope, $action, $ids));
            } catch (Throwable $e) {
                report($e);
            }
        });
    }
}
