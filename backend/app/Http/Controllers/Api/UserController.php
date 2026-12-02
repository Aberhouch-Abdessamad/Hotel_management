<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    use ApiResponse;

    public function index(Request $request): \Illuminate\Http\Resources\Json\JsonResource
    {
        $users = User::query()
            ->with('roles')
            ->when($request->filled('search'), function ($q) use ($request) {
                $search = $request->string('search');
                $q->where(function ($q) use ($search) {
                    $q->where('name', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%");
                });
            })
            ->when($request->filled('role'), fn ($q) => $q->role($request->string('role')))
            ->when($request->filled('is_active'), fn ($q) => $q->where('is_active', $request->boolean('is_active')))
            ->orderBy('name')
            ->paginate((int) $request->input('per_page', 15));

        return $this->paginated($users, UserResource::class);
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $data = $request->validated();

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'phone' => $data['phone'] ?? null,
            'is_active' => $data['is_active'],
        ]);

        $user->syncRoles($data['roles']);

        ActivityLogger::log('staff.user_created', $request->user(), $user, [
            'roles' => $data['roles'],
        ]);

        return $this->created([
            'data' => (new UserResource($user->load('roles', 'permissions')))->resolve(),
        ]);
    }

    public function show(User $user): UserResource
    {
        return new UserResource($user->load('roles', 'permissions'));
    }

    public function update(UpdateUserRequest $request, User $user): UserResource
    {
        $data = $request->validated();
        $before = $user->only(['name', 'email', 'phone', 'is_active']);
        $beforeRoles = $user->getRoleNames()->implode(', ');

        $user->fill([
            'name' => $data['name'],
            'email' => $data['email'],
            'phone' => $data['phone'] ?? null,
            'is_active' => $data['is_active'],
            ...($data['password'] ?? null ? ['password' => $data['password']] : []),
        ])->save();

        $user->syncRoles($data['roles']);

        ActivityLogger::log('staff.user_updated', $request->user(), $user, [
            'before' => $before,
            'after' => $user->only(['name', 'email', 'phone', 'is_active']),
            'roles_before' => $beforeRoles,
            'roles_after' => $data['roles'],
            'password_reset' => isset($data['password']),
        ]);

        return new UserResource($user->fresh(['roles', 'permissions']));
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $auth = $request->user();

        if ($user->id === $auth->id) {
            return $this->error('You cannot delete your own account.', 422);
        }

        if ($user->hasRole('Super Admin')) {
            return $this->error('Super Administrators cannot be deleted.', 422);
        }

        $user->delete();

        ActivityLogger::log('staff.user_deleted', $auth, $user, [
            'email' => $user->email,
        ]);

        return $this->noContent();
    }
}
