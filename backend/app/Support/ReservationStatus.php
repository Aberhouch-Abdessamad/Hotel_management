<?php

namespace App\Support;

/**
 * Reservation lifecycle. Transitions are enforced by ReservationService;
 * the map below is the single definition of what may follow what.
 */
final class ReservationStatus
{
    public const PENDING = 'pending';
    public const CONFIRMED = 'confirmed';
    public const CHECKED_IN = 'checked_in';
    public const CHECKED_OUT = 'checked_out';
    public const CANCELLED = 'cancelled';
    public const NO_SHOW = 'no_show';

    /** Statuses that hold rooms against the inventory. */
    public const BLOCKING = [self::PENDING, self::CONFIRMED, self::CHECKED_IN];

    /** Statuses whose stay-nights count as sold for analytics. */
    public const SOLD = [self::CONFIRMED, self::CHECKED_IN, self::CHECKED_OUT];

    /** Reservation details (dates/rooms) may still be modified. */
    public const MODIFIABLE = [self::PENDING, self::CONFIRMED];

    public static function all(): array
    {
        return [self::PENDING, self::CONFIRMED, self::CHECKED_IN, self::CHECKED_OUT, self::CANCELLED, self::NO_SHOW];
    }

    public static function transitions(string $from): array
    {
        return match ($from) {
            self::PENDING => [self::CONFIRMED, self::CANCELLED],
            self::CONFIRMED => [self::CHECKED_IN, self::CANCELLED, self::NO_SHOW],
            self::CHECKED_IN => [self::CHECKED_OUT],
            default => [],
        };
    }

    public static function label(string $status): string
    {
        return match ($status) {
            self::PENDING => 'Pending',
            self::CONFIRMED => 'Confirmed',
            self::CHECKED_IN => 'Checked In',
            self::CHECKED_OUT => 'Checked Out',
            self::CANCELLED => 'Cancelled',
            self::NO_SHOW => 'No Show',
            default => ucfirst($status),
        };
    }
}
