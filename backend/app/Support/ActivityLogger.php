<?php

namespace App\Support;

use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/**
 * Lightweight user-activity tracker ("who did what").
 * Financial-grade changes go through AuditLogger instead.
 */
final class ActivityLogger
{
    public static function log(
        string $event,
        ?User $user = null,
        ?Model $subject = null,
        array $properties = [],
    ): void {
        ActivityLog::create([
            'user_id' => $user?->id,
            'event' => $event,
            'subject_type' => $subject ? $subject::class : null,
            'subject_id' => $subject?->getKey(),
            'properties' => $properties,
            'ip_address' => request()?->ip(),
            'user_agent' => request()?->userAgent(),
            'created_at' => now(),
        ]);
    }
}
