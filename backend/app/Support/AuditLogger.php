<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/**
 * Append-only audit trail for financial and critical records.
 *
 * Writes the complete before/after snapshot so any invoice, payment
 * or pricing change remains reconstructable. Never call from code that
 * does destructive bulk operations blindly.
 */
final class AuditLogger
{
    public static function record(
        string $entity,
        $entityId,
        string $action,
        ?array $before = null,
        ?array $after = null,
        ?string $reason = null,
        ?User $user = null,
    ): AuditLog {
        return AuditLog::create([
            'user_id' => $user?->id ?: auth()->id(),
            'entity' => $entity,
            'entity_id' => $entityId,
            'action' => $action,
            'before' => $before,
            'after' => $after,
            'reason' => $reason,
            'ip_address' => request()?->ip(),
            'created_at' => now(),
        ]);
    }

    /** Log a model mutation with automatic before/after snapshots. */
    public static function changes(Model $model, string $action, ?string $reason = null): AuditLog
    {
        return self::record(
            entity: $model->getTable(),
            entityId: $model->getKey(),
            action: $action,
            before: $model->getOriginal(),
            after: $action === 'delete' ? null : $model->getAttributes(),
            reason: $reason,
        );
    }
}
