<?php

namespace App\Http\Controllers\Api\Auth;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Resources\UserResource;
use App\Support\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    use ApiResponse;

    public function login(LoginRequest $request): JsonResponse
    {
        $user = \App\Models\User::query()
            ->where('email', $request->validated('email'))
            ->first();

        if (! $user || ! Hash::check($request->validated('password'), $user->password)) {
            throw ValidationException::withMessages([
                'email' => [__('auth.failed')],
            ]);
        }

        if (! $user->is_active) {
            return $this->error('Your account has been deactivated. Contact an administrator.', 403);
        }

        $device = $request->validated('device_name') ?: ($request->userAgent() ? substr($request->userAgent(), 0, 120) : 'web');
        $token = $user->createToken($device);

        $user->forceFill(['last_login_at' => now()])->save();

        ActivityLogger::log('auth.login', $user, $user, ['device' => $device]);

        return response()->json([
            'data' => [
                'token' => $token->plainTextToken,
                'user' => (new UserResource($user->load('roles', 'permissions')))->resolve(),
            ],
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        ActivityLogger::log('auth.logout', $request->user(), $request->user());

        return $this->noContent();
    }

    public function me(Request $request): UserResource
    {
        return new UserResource($request->user()->load('roles', 'permissions'));
    }
}
