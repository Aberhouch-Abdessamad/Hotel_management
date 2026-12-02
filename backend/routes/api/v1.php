<?php

use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\BillingController;
use App\Http\Controllers\Api\FrontDeskController;
use App\Http\Controllers\Api\HousekeepingController;
use App\Http\Controllers\Api\MaintenanceController;
use App\Http\Controllers\Api\PricingController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\ReservationController;
use App\Http\Controllers\Api\ServiceController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\AmenityController;
use App\Http\Controllers\Api\GuestController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PermissionController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\RoomController;
use App\Http\Controllers\Api\RoomTypeController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| LUXORA API v1
|--------------------------------------------------------------------------
| Route middleware is the first authorization layer (module permissions);
| services and policies enforce action-level rules behind it. Any-of
| permissions use spatie's pipe syntax.
|--------------------------------------------------------------------------
*/

// Notes endpoints are nested so URL structure mirrors ownership.
Route::prefix('guests')->group(function () {
    Route::middleware('permission:guests.view')->group(function () {
        Route::get('/', [GuestController::class, 'index']);
        Route::get('/{guest}', [GuestController::class, 'show'])->whereNumber('guest');
        Route::get('/{guest}/profile', [GuestController::class, 'profile'])->whereNumber('guest');
    });
    Route::middleware('permission:guests.manage')->group(function () {
        Route::post('/', [GuestController::class, 'store']);
        Route::put('/{guest}', [GuestController::class, 'update'])->whereNumber('guest');
        Route::delete('/{guest}', [GuestController::class, 'destroy'])->whereNumber('guest');
        Route::post('/{guest}/notes', [GuestController::class, 'addNote'])->whereNumber('guest');
        Route::delete('/{guest}/notes/{note}', [GuestController::class, 'deleteNote'])->where(['guest' => '[0-9]+', 'note' => '[0-9]+']);
    });
});

// Room inventory: shared view permission, management behind .manage.
Route::prefix('rooms')->group(function () {
    Route::middleware('permission:room-management.view')->group(function () {
        Route::get('/', [RoomController::class, 'index']);
        Route::get('/{room}', [RoomController::class, 'show'])->whereNumber('room');
        Route::put('/{room}/status', [RoomController::class, 'transitionStatus'])->whereNumber('room');
    });
    Route::middleware('permission:room-management.manage')->group(function () {
        Route::post('/', [RoomController::class, 'store']);
        Route::put('/{room}', [RoomController::class, 'update'])->whereNumber('room');
        Route::delete('/{room}', [RoomController::class, 'destroy'])->whereNumber('room');
    });
});

Route::prefix('room-types')->group(function () {
    Route::get('/', [RoomTypeController::class, 'index'])->middleware('permission:room-management.view');
    Route::get('/{room_type}', [RoomTypeController::class, 'show'])->whereNumber('room_type')
        ->middleware('permission:room-management.view');
    Route::middleware('permission:room-management.manage')->group(function () {
        Route::post('/', [RoomTypeController::class, 'store']);
        Route::put('/{room_type}', [RoomTypeController::class, 'update'])->whereNumber('room_type');
        Route::delete('/{room_type}', [RoomTypeController::class, 'destroy'])->whereNumber('room_type');
        Route::post('/{room_type}/photos', [RoomTypeController::class, 'uploadPhoto'])->whereNumber('room_type');
        Route::delete('/{room_type}/photos/{photo}', [RoomTypeController::class, 'deletePhoto'])
            ->where(['room_type' => '[0-9]+', 'photo' => '[0-9]+']);
    });
});

Route::prefix('amenities')->group(function () {
    Route::get('/', [AmenityController::class, 'index'])->middleware('permission:room-management.view');
    Route::middleware('permission:room-management.manage')->group(function () {
        Route::post('/', [AmenityController::class, 'store']);
        Route::delete('/{amenity}', [AmenityController::class, 'destroy'])->whereNumber('amenity');
    });
});

// Notifications (own notifications for every authenticated user)
Route::prefix('notifications')->group(function () {
    Route::get('/', [NotificationController::class, 'index']);
    Route::get('/unread-count', [NotificationController::class, 'unreadCount']);
    Route::post('/read-all', [NotificationController::class, 'readAll']);
    Route::post('/{notification}/read', [NotificationController::class, 'read']);
});

// Staff & access management
Route::middleware('permission:staff.view')->group(function () {
    Route::get('/users', [UserController::class, 'index']);
    Route::get('/users/{user}', [UserController::class, 'show'])
        ->whereNumber('user');
    Route::middleware('permission:staff.manage')->group(function () {
        Route::post('/users', [UserController::class, 'store']);
        Route::put('/users/{user}', [UserController::class, 'update'])->whereNumber('user');
        Route::delete('/users/{user}', [UserController::class, 'destroy'])->whereNumber('user');
    });

    Route::get('/activity-logs', [ActivityLogController::class, 'index'])
        ->middleware('permission:activity.view');
});

Route::middleware('permission:roles.view')->group(function () {
    Route::get('/roles', [RoleController::class, 'index']);
    Route::get('/permissions', [PermissionController::class, 'index']);
});

Route::middleware('permission:roles.manage')->group(function () {
    Route::post('/roles', [RoleController::class, 'store']);
    Route::put('/roles/{role}', [RoleController::class, 'update'])->whereNumber('role');
    Route::delete('/roles/{role}', [RoleController::class, 'destroy'])->whereNumber('role');
});

/*
|--------------------------------------------------------------------------
| Command Center
|--------------------------------------------------------------------------
*/
Route::get('/dashboard', [ReportController::class, 'dashboard'])->middleware('permission:dashboard.view');

/*
|--------------------------------------------------------------------------
| Reservation engine & timeline
|--------------------------------------------------------------------------
*/
Route::prefix('reservations')->group(function () {
    Route::middleware('permission:reservations.view')->group(function () {
        Route::get('/', [ReservationController::class, 'index']);
        Route::get('/timeline', [ReservationController::class, 'timeline']);
        Route::get('/availability', [ReservationController::class, 'availability']);
        Route::post('/quote', [ReservationController::class, 'quote']);
        Route::get('/{reservation}', [ReservationController::class, 'show'])->whereNumber('reservation');
        Route::get('/{reservation}/history', [ReservationController::class, 'history'])->whereNumber('reservation');
        Route::get('/{reservation}/folio', [ReservationController::class, 'folio'])->whereNumber('reservation');
    });
    Route::middleware('permission:reservations.manage')->group(function () {
        Route::post('/', [ReservationController::class, 'store']);
        Route::put('/{reservation}', [ReservationController::class, 'update'])->whereNumber('reservation');
        Route::post('/{reservation}/move', [ReservationController::class, 'move'])->whereNumber('reservation');
        Route::post('/{reservation}/confirm', [ReservationController::class, 'confirm'])->whereNumber('reservation');
        Route::post('/{reservation}/no-show', [ReservationController::class, 'noShow'])->whereNumber('reservation');
        Route::post('/{reservation}/deposits', [ReservationController::class, 'deposit'])->whereNumber('reservation');
    });
    Route::post('/{reservation}/cancel', [ReservationController::class, 'cancel'])->whereNumber('reservation')
        ->middleware('permission:reservations.cancel');
});

/*
|--------------------------------------------------------------------------
| Front desk
|--------------------------------------------------------------------------
*/
Route::prefix('front-desk')->group(function () {
    Route::get('/board', [FrontDeskController::class, 'board'])->middleware('permission:frontdesk.checkin|frontdesk.checkout');
    Route::post('/walk-in', [FrontDeskController::class, 'walkIn'])->middleware('permission:frontdesk.checkin');
    Route::post('/{reservation}/check-in', [FrontDeskController::class, 'checkIn'])->whereNumber('reservation')->middleware('permission:frontdesk.checkin');
    Route::get('/{reservation}/checkout-preview', [FrontDeskController::class, 'checkoutPreview'])->whereNumber('reservation')->middleware('permission:frontdesk.checkout');
    Route::post('/{reservation}/check-out', [FrontDeskController::class, 'checkOut'])->whereNumber('reservation')->middleware('permission:frontdesk.checkout');
});

/*
|--------------------------------------------------------------------------
| Billing & payments
|--------------------------------------------------------------------------
*/
Route::prefix('billing')->group(function () {
    Route::middleware('permission:billing.view')->group(function () {
        Route::get('/invoices', [BillingController::class, 'index']);
        Route::get('/invoices/{invoice}', [BillingController::class, 'show'])->whereNumber('invoice');
        Route::get('/payments', [BillingController::class, 'payments']);
    });
    Route::middleware('permission:billing.manage')->group(function () {
        Route::post('/invoices/{invoice}/issue', [BillingController::class, 'issue'])->whereNumber('invoice');
        Route::post('/invoices/{invoice}/cancel', [BillingController::class, 'cancel'])->whereNumber('invoice');
        Route::post('/invoices/{invoice}/items', [BillingController::class, 'addLine'])->whereNumber('invoice');
        Route::post('/invoices/{invoice}/items/{item}/remove', [BillingController::class, 'removeLine'])->where(['invoice' => '[0-9]+', 'item' => '[0-9]+']);
    });
    Route::post('/invoices/{invoice}/payments', [BillingController::class, 'pay'])->whereNumber('invoice')
        ->middleware('permission:billing.manage|frontdesk.checkout');
    Route::post('/payments/{payment}/refund', [BillingController::class, 'refund'])->whereNumber('payment')
        ->middleware('permission:billing.refund');
});

/*
|--------------------------------------------------------------------------
| Hotel services
|--------------------------------------------------------------------------
*/
Route::prefix('services')->group(function () {
    Route::middleware('permission:services.view')->group(function () {
        Route::get('/', [ServiceController::class, 'index']);
        Route::get('/orders', [ServiceController::class, 'orders']);
    });
    Route::middleware('permission:services.manage')->group(function () {
        Route::post('/', [ServiceController::class, 'store']);
        Route::put('/{service}', [ServiceController::class, 'update'])->whereNumber('service');
        Route::delete('/{service}', [ServiceController::class, 'destroy'])->whereNumber('service');
    });
    Route::middleware('permission:services.order|services.manage')->group(function () {
        Route::post('/orders', [ServiceController::class, 'order']);
        Route::post('/orders/{order}/deliver', [ServiceController::class, 'deliver'])->whereNumber('order');
        Route::post('/orders/{order}/cancel', [ServiceController::class, 'cancelOrder'])->whereNumber('order');
    });
});

/*
|--------------------------------------------------------------------------
| Housekeeping
|--------------------------------------------------------------------------
*/
Route::prefix('housekeeping')->group(function () {
    Route::middleware('permission:housekeeping.view|housekeeping.execute')->group(function () {
        Route::get('/tasks', [HousekeepingController::class, 'index']);
        Route::post('/tasks/{task}/start', [HousekeepingController::class, 'start'])->whereNumber('task');
        Route::post('/tasks/{task}/complete', [HousekeepingController::class, 'complete'])->whereNumber('task');
        Route::post('/tasks/{task}/report-issue', [HousekeepingController::class, 'reportIssue'])->whereNumber('task');
    });
    Route::middleware('permission:housekeeping.manage')->group(function () {
        Route::post('/tasks', [HousekeepingController::class, 'store']);
        Route::post('/tasks/{task}/assign', [HousekeepingController::class, 'assign'])->whereNumber('task');
        Route::post('/tasks/{task}/inspect', [HousekeepingController::class, 'inspect'])->whereNumber('task');
        Route::get('/staff', [HousekeepingController::class, 'staff']);
    });
});

/*
|--------------------------------------------------------------------------
| Maintenance
|--------------------------------------------------------------------------
*/
Route::prefix('maintenance')->group(function () {
    Route::middleware('permission:maintenance.view|maintenance.execute|maintenance.request')->group(function () {
        Route::get('/', [MaintenanceController::class, 'index']);
        Route::post('/', [MaintenanceController::class, 'store']);
    });
    Route::middleware('permission:maintenance.execute|maintenance.manage')->group(function () {
        Route::post('/{maintenance}/start', [MaintenanceController::class, 'start'])->whereNumber('maintenance');
        Route::post('/{maintenance}/complete', [MaintenanceController::class, 'complete'])->whereNumber('maintenance');
    });
    Route::middleware('permission:maintenance.manage')->group(function () {
        Route::get('/technicians', [MaintenanceController::class, 'technicians']);
        Route::post('/{maintenance}/assign', [MaintenanceController::class, 'assign'])->whereNumber('maintenance');
        Route::post('/{maintenance}/verify', [MaintenanceController::class, 'verify'])->whereNumber('maintenance');
        Route::post('/{maintenance}/cancel', [MaintenanceController::class, 'cancel'])->whereNumber('maintenance');
    });
});

/*
|--------------------------------------------------------------------------
| Pricing engine & property settings
|--------------------------------------------------------------------------
*/
Route::prefix('pricing')->group(function () {
    Route::middleware('permission:pricing.view')->group(function () {
        Route::get('/rules', [PricingController::class, 'rules']);
        Route::get('/discounts', [PricingController::class, 'discounts']);
        Route::get('/calendar', [PricingController::class, 'calendar']);
    });
    Route::middleware('permission:pricing.manage')->group(function () {
        Route::post('/rules', [PricingController::class, 'storeRule']);
        Route::put('/rules/{rule}', [PricingController::class, 'updateRule'])->whereNumber('rule');
        Route::delete('/rules/{rule}', [PricingController::class, 'destroyRule'])->whereNumber('rule');
        Route::post('/discounts', [PricingController::class, 'storeDiscount']);
        Route::put('/discounts/{discount}', [PricingController::class, 'updateDiscount'])->whereNumber('discount');
        Route::delete('/discounts/{discount}', [PricingController::class, 'destroyDiscount'])->whereNumber('discount');
        Route::put('/settings', [PricingController::class, 'updateSettings']);
    });
});
// Settings are read by every module (currency, tax, times).
Route::get('/settings', [PricingController::class, 'settings']);

/*
|--------------------------------------------------------------------------
| Reports & audit
|--------------------------------------------------------------------------
*/
Route::get('/reports/overview', [ReportController::class, 'overview'])->middleware('permission:reports.view');
Route::get('/audit-logs', [AuditLogController::class, 'index'])->middleware('permission:audit.view');
