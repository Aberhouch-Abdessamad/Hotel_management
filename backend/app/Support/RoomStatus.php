<?php

namespace App\Support;

/**
 * Canonical room lifecycle states. Shared by models, services, resources
 * and (mirrored) the frontend status language.
 */
final class RoomStatus
{
    public const AVAILABLE = 'available';
    public const RESERVED = 'reserved';
    public const OCCUPIED = 'occupied';
    public const NEEDS_CLEANING = 'needs_cleaning';
    public const CLEANING = 'cleaning';
    public const MAINTENANCE = 'maintenance';

    /** @return list<string> */
    public static function all(): array
    {
        return [
            self::AVAILABLE,
            self::RESERVED,
            self::OCCUPIED,
            self::NEEDS_CLEANING,
            self::CLEANING,
            self::MAINTENANCE,
        ];
    }

    /**
     * Allowed explicit transitions. Reservation/checkout flows use the same
     * rules through RoomStatusService, so any state change in the system
     * passes through one auditable place.
     */
    public static function transitions(string $from): array
    {
        return match ($from) {
            self::AVAILABLE => [self::RESERVED, self::OCCUPIED, self::CLEANING, self::MAINTENANCE],
            self::RESERVED => [self::AVAILABLE, self::OCCUPIED, self::MAINTENANCE, self::CLEANING],
            self::OCCUPIED => [self::NEEDS_CLEANING, self::MAINTENANCE],
            self::NEEDS_CLEANING => [self::CLEANING, self::MAINTENANCE],
            self::CLEANING => [self::AVAILABLE, self::NEEDS_CLEANING, self::MAINTENANCE],
            self::MAINTENANCE => [self::AVAILABLE, self::NEEDS_CLEANING],
            default => [],
        };
    }

    public static function label(string $status): string
    {
        return match ($status) {
            self::AVAILABLE => 'Available',
            self::RESERVED => 'Reserved',
            self::OCCUPIED => 'Occupied',
            self::NEEDS_CLEANING => 'Needs Cleaning',
            self::CLEANING => 'Cleaning',
            self::MAINTENANCE => 'Maintenance',
            default => ucfirst($status),
        };
    }
}
