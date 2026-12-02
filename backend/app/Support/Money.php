<?php

namespace App\Support;

/**
 * Monetary arithmetic helpers. Amounts are rounded half-up to cents at
 * every persisted boundary so totals reconcile exactly with their lines.
 */
final class Money
{
    public static function round(float|int|string|null $value): float
    {
        return round((float) $value, 2, PHP_ROUND_HALF_UP);
    }

    public static function percentOf(float $base, float $percent): float
    {
        return self::round($base * $percent / 100);
    }
}
