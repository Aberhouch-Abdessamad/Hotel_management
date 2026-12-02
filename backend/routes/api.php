<?php

use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\Auth\AuthController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PermissionController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| LUXORA API — /api/v1
|--------------------------------------------------------------------------
| All business routes live under a version prefix so the contract can
| evolve without breaking the SPA (see api/v1.php). The unversioned
| /api/auth endpoints stay here as the shared authentication surface.
*/

Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:auth');

Route::middleware(['auth:sanctum', 'throttle:api'])->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/auth/me', [AuthController::class, 'me']);

    Route::prefix('v1')->middleware('idempotent')->group(function () {
        require __DIR__.'/api/v1.php';
    });
});
