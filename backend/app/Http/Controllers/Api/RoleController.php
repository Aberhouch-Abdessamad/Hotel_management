<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Resources\RoleResource;
use App\Models\User;
use App\Support\ActivityLogger;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

class RoleController extends Controller
{
    use ApiResponse;

    public function index(Request $request): \Illuminate\Http\Resources\Json\JsonResource
    {
        $roles = Role::query()
            ->withCount(['permissions', 'users'])
            ->orderBy('id')
            ->get();

        return RoleResource::collection($roles);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['name'] = trim(strtolower($data['name'] ?? ''));

        if (Role::where('name', $data['name'])->where('guard_name', 'web')->exists()) {
            return $this->error('A role with this name already exists.', 422);
        }

        $role = DB::transaction(function () use ($data) {
            $role = Role::create(['name' => $data['name']]);
            $this->syncPermissions($role, $data['permissions'] ?? []);

            return $role;
        });

        ActivityLogger::log('roles.role_created', $request->user(), new User(['name' => 'system']), [
            'role' => $role->name,
            'permissions' => $role->permissions->pluck('name'),
        ]);

        return $this->created([
            'data' => (new RoleResource($role->load('permissions', 'users')))->resolve(),
        ]);
    }

    public function update(Request $request, Role $role): JsonResponse
    {
        $data = $this->validated($request);
        $data['name'] = trim(strtolower($data['name'] ?? $role->name));

        $taken = Role::where('name', $data['name'])->where('guard_name', 'web')
            ->where('id', '!=', $role->id)->exists();
        if ($taken) {
            return $this->error('A role with this name already exists.', 422);
        }

        DB::transaction(function () use ($role, $data) {
            $role->update(['name' => $data['name']]);
            $this->syncPermissions($role, $data['permissions'] ?? []);
        });

        ActivityLogger::log('roles.role_updated', $request->user(), new User(['name' => 'system']), [
            'role' => $role->name,
            'permissions' => $role->permissions->pluck('name'),
        ]);

        return new RoleResource($role->fresh(['permissions', 'users']));
    }

    public function destroy(Request $request, Role $role): JsonResponse
    {
        if ($role->name === 'Super Admin') {
            return $this->error('The Super Admin role cannot be deleted.', 422);
        }

        $usersWith = $role->users()->count();
        if ($usersWith > 0) {
            return $this->error("{$usersWith} user(s) still hold this role. Reassign them first.", 422);
        }

        $name = $role->name;
        $role->delete();

        ActivityLogger::log('roles.role_deleted', $request->user(), new User(['name' => 'system']), [
            'role' => $name,
        ]);

        return $this->noContent();
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'permissions' => ['array'],
            'permissions.*' => ['string', Rule::in(Permissions::all())],
        ]);
    }

    private function syncPermissions(Role $role, array $names): void
    {
        $role->syncPermissions(
            Permission::whereIn('name', $names)->get()
        );
    }
}
