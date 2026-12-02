<?php

namespace Database\Seeders;

use App\Support\Permissions;
use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

/**
 * Builds the RBAC catalogue. Idempotent: safe to re-run without
 * detaching role assignments.
 */
class RolesAndPermissionsSeeder extends Seeder
{
    public function run(): void
    {
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();

        // --- Permissions -----------------------------------------------------
        foreach (Permissions::all() as $name) {
            Permission::findOrCreate($name, 'web');
        }

        // --- Role definitions -----------------------------------------------
        $catalogue = Permissions::all();
        $manager = $catalogue; // hotel manager: full operational catalogue

        $roles = [
            'Super Admin' => $catalogue,
            'Hotel Manager' => $manager,
            'Receptionist' => [
                'dashboard.view',
                'room-management.view',
                ...Permissions::RESERVATIONS,
                ...Permissions::FRONT_DESK,
                ...Permissions::GUESTS,
                'services.view', 'services.order',
                'billing.view',
                'housekeeping.view',
            ],
            'Accountant' => [
                'dashboard.view',
                'room-management.view',
                'reservations.view',
                'guests.view',
                ...Permissions::BILLING,
                'services.view',
                ...Permissions::PRICING,
                'reports.view',
            ],
            'Housekeeping Staff' => [
                'dashboard.view',
                'room-management.view',
                'housekeeping.execute',
                'maintenance.view',
                'maintenance.request',
            ],
            'Maintenance Staff' => [
                'dashboard.view',
                'room-management.view',
                'maintenance.execute',
            ],
        ];

        foreach ($roles as $name => $permissions) {
            $role = Role::findOrCreate($name, 'web');

            $role->syncPermissions(
                Permission::whereIn('name', $permissions)->get()
            );
        }

        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();
    }
}
