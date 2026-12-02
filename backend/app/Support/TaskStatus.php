<?php

namespace App\Support;

/**
 * Housekeeping and maintenance workflow states.
 */
final class TaskStatus
{
    // Housekeeping
    public const HK_PENDING = 'pending';
    public const HK_ASSIGNED = 'assigned';
    public const HK_IN_PROGRESS = 'in_progress';
    public const HK_COMPLETED = 'completed';
    public const HK_INSPECTED = 'inspected';

    public const HK_ALL = [self::HK_PENDING, self::HK_ASSIGNED, self::HK_IN_PROGRESS, self::HK_COMPLETED, self::HK_INSPECTED];
    public const HK_OPEN = [self::HK_PENDING, self::HK_ASSIGNED, self::HK_IN_PROGRESS];
    public const HK_TYPES = ['checkout_clean', 'stayover', 'deep_clean', 'turndown'];

    // Maintenance
    public const MT_OPEN = 'open';
    public const MT_ASSIGNED = 'assigned';
    public const MT_IN_PROGRESS = 'in_progress';
    public const MT_COMPLETED = 'completed';
    public const MT_VERIFIED = 'verified';
    public const MT_CANCELLED = 'cancelled';

    public const MT_ALL = [self::MT_OPEN, self::MT_ASSIGNED, self::MT_IN_PROGRESS, self::MT_COMPLETED, self::MT_VERIFIED, self::MT_CANCELLED];
    /** Requests that are still unresolved (and may keep a room blocked). */
    public const MT_ACTIVE = [self::MT_OPEN, self::MT_ASSIGNED, self::MT_IN_PROGRESS, self::MT_COMPLETED];
    public const MT_CATEGORIES = ['plumbing', 'electrical', 'hvac', 'furniture', 'appliance', 'general'];

    public const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

    public static function priorityRank(string $priority): int
    {
        return match ($priority) {
            'urgent' => 4,
            'high' => 3,
            'normal' => 2,
            default => 1,
        };
    }
}
