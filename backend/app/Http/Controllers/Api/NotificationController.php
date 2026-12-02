<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Notifications\DatabaseNotification;

class NotificationController extends Controller
{
    public function index(Request $request): \Illuminate\Http\Resources\Json\JsonResource
    {
        $notifications = $request->user()
            ->notifications()
            ->latest()
            ->paginate((int) $request->input('per_page', 15));

        return \App\Http\Resources\ServerNotificationResource::collection($notifications)
            ->additional([
                'unread_count' => $request->user()->unreadNotifications()->count(),
            ]);
    }

    public function unreadCount(Request $request): JsonResponse
    {
        return response()->json([
            'data' => ['unread_count' => $request->user()->unreadNotifications()->count()],
        ]);
    }

    public function read(Request $request, DatabaseNotification $notification): JsonResponse
    {
        abort_unless($notification->notifiable_id === $request->user()->id, 403);

        $notification->markAsRead();

        return $this->void();
    }

    public function readAll(Request $request): JsonResponse
    {
        $request->user()->unreadNotifications->each->markAsRead();

        return $this->void();
    }

    private function void(): JsonResponse
    {
        return response()->json(['data' => ['ok' => true]]);
    }
}
