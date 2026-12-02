<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Spatie\Permission\Models\Permission;

class PermissionController extends Controller
{
    use ApiResponse;

    /**
     * Return the full permission catalogue grouped by module, so role
     * editors render consistent groupings without hardcoding.
     */
    public function index(): JsonResponse
    {
        $modules = [
            'Dashboard' => Permissions::DASHBOARD,
            'Room Management' => Permissions::ROOMS,
            'Reservations' => Permissions::RESERVATIONS,
            'Front Desk' => Permissions::FRONT_DESK,
            'Guests' => Permissions::GUESTS,
            'Housekeeping' => Permissions::HOUSEKEEPING,
            'Maintenance' => Permissions::MAINTENANCE,
            'Billing' => Permissions::BILLING,
            'Services' => Permissions::SERVICES,
            'Pricing' => Permissions::PRICING,
            'Reports' => Permissions::REPORTS,
            'Staff' => Permissions::STAFF,
            'Roles' => Permissions::ROLES,
            'Activity' => Permissions::ACTIVITY,
            'Audit' => Permissions::AUDIT,
        ];

        $existing = Permission::whereIn('name', Permissions::all())->pluck('name', 'name');

        $grouped = collect($modules)->map(fn ($items) => collect($items)
            ->map(fn ($name) => ['name' => $name, 'granted' => $existing->has($name)])
            ->values()
        );

        return response()->json(['data' => $grouped]);
    }
}
