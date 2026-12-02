<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreRoomRequest;
use App\Http\Requests\TransitionRoomStatusRequest;
use App\Http\Requests\UpdateRoomRequest;
use App\Http\Resources\RoomResource;
use App\Models\Room;
use App\Services\Rooms\RoomStatusService;
use App\Support\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RoomController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResource
    {
        $rooms = Room::query()
            ->with(['roomType.amenities', 'roomType.photos'])
            ->when($request->filled('search'), function ($q) use ($request) {
                $search = $request->string('search');
                $q->where(function ($q) use ($search) {
                    $q->where('number', 'like', "%{$search}%")
                        ->orWhereHas('roomType', fn ($qt) => $qt->where('name', 'like', "%{$search}%"));
                });
            })
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')))
            ->when($request->filled('room_type_id'), fn ($q) => $q->where('room_type_id', $request->integer('room_type_id')))
            ->when($request->filled('floor'), fn ($q) => $q->where('floor', $request->integer('floor')))
            ->when($request->boolean('active_only'), fn ($q) => $q->where('is_active', true))
            ->orderBy('number')
            ->paginate((int) $request->input('per_page', 50));

        return $this->paginated($rooms, RoomResource::class);
    }

    public function store(StoreRoomRequest $request): JsonResponse
    {
        $room = Room::create([
            'room_type_id' => $request->validated('room_type_id'),
            'number' => $request->validated('number'),
            'floor' => $request->validated('floor'),
            'status' => $request->validated('status') ?? \App\Support\RoomStatus::AVAILABLE,
            'status_note' => $request->validated('status_note'),
            'description' => $request->validated('description'),
            'is_active' => $request->validated('is_active'),
            'status_changed_at' => now(),
        ]);

        ActivityLogger::log('rooms.created', $request->user(), $room, ['number' => $room->number]);

        return $this->created([
            'data' => (new RoomResource($room->load('roomType.amenities')))->resolve(),
        ]);
    }

    public function show(Room $room): RoomResource
    {
        return new RoomResource($room->load(['roomType.amenities', 'roomType.photos']));
    }

    /**
     * Static attributes only. Lifecycle status changes are forbidden here —
     * they must pass through PUT /rooms/{room}/status so transitions stay
     * auditable and event-streamed.
     */
    public function update(UpdateRoomRequest $request, Room $room): RoomResource
    {
        $room->update($request->validated());

        return new RoomResource($room->load('roomType.amenities'));
    }

    public function destroy(Request $request, Room $room): JsonResponse
    {
        // Archive via soft delete: reservations and financial history keep
        // referencing the room.
        $room->delete();

        ActivityLogger::log('rooms.archived', $request->user(), $room, ['number' => $room->number]);

        return $this->noContent();
    }

    public function transitionStatus(TransitionRoomStatusRequest $request, RoomStatusService $service, Room $room): RoomResource
    {
        $room = $service->transition(
            $room,
            $request->validated('status'),
            $request->validated('note'),
            $request->user()?->id,
        );

        return new RoomResource($room->load('roomType.amenities'));
    }
}
