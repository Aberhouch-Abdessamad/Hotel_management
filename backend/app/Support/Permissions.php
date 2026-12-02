<?php

namespace App\Support;

/**
 * Single source of truth for LUXORA's RBAC catalogue.
 *
 * Permissions follow a `{module}.{action}` convention. The seeder builds
 * roles from this map and the frontend gates UI affordances on the same
 * strings, so the catalogue must not drift silently.
 */
final class Permissions
{
    public const DASHBOARD = ['dashboard.view'];

    public const ROOMS = [
        'room-management.view',
        'room-management.manage',
    ];

    public const RESERVATIONS = [
        'reservations.view',
        'reservations.manage',
        'reservations.cancel',
    ];

    public const FRONT_DESK = [
        'frontdesk.checkin',
        'frontdesk.checkout',
    ];

    public const GUESTS = [
        'guests.view',
        'guests.manage',
    ];

    public const HOUSEKEEPING = [
        'housekeeping.view',
        'housekeeping.manage',
        'housekeeping.execute',
    ];

    public const MAINTENANCE = [
        'maintenance.view',
        'maintenance.manage',
        'maintenance.execute',
        'maintenance.request',
    ];

    public const BILLING = [
        'billing.view',
        'billing.manage',
        'billing.refund',
    ];

    public const SERVICES = [
        'services.view',
        'services.manage',
        'services.order',
    ];

    public const PRICING = [
        'pricing.view',
        'pricing.manage',
    ];

    public const REPORTS = ['reports.view'];

    public const STAFF = [
        'staff.view',
        'staff.manage',
    ];

    public const ROLES = [
        'roles.view',
        'roles.manage',
    ];

    public const ACTIVITY = ['activity.view'];

    public const AUDIT = ['audit.view'];

    /** @return list<string> */
    public static function all(): array
    {
        return array_values(array_merge(
            self::DASHBOARD,
            self::ROOMS,
            self::RESERVATIONS,
            self::FRONT_DESK,
            self::GUESTS,
            self::HOUSEKEEPING,
            self::MAINTENANCE,
            self::BILLING,
            self::SERVICES,
            self::PRICING,
            self::REPORTS,
            self::STAFF,
            self::ROLES,
            self::ACTIVITY,
            self::AUDIT,
        ));
    }
}
