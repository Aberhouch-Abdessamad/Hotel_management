<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreRoomTypeRequest;
use App\Http\Requests\UpdateRoomTypeRequest;
use App\Http\Requests\UploadRoomPhotoRequest;
use App\Http\Resources\RoomTypeResource;
use App\Models\Amenity;
use App\Models\RoomType;
use App\Support\ActivityLogger;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class RoomTypeController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResource
    {
        $types = RoomType::query()
            ->with(['amenities', 'photos'])
            ->withCount('rooms')
            ->when($request->filled('is_active'), fn ($q) => $q->where('is_active', $request->boolean('is_active')))
            ->orderBy('name')
            ->get();

        return RoomTypeResource::collection($types);
    }

    public function store(StoreRoomTypeRequest $request): JsonResponse
    {
        $type = DB::transaction(function () {
            $roomType = RoomType::create($this->safeAttributes($this->validated()));
            $roomType->amenities()->sync($this->amenityIds());

            return $roomType;
        });

        ActivityLogger::log('room_types.created', $request->user(), $type, ['name' => $type->name]);

        return $this->created([
            'data' => (new RoomTypeResource($type->load(['amenities', 'photos'])))->resolve(),
        ]);
    }

    public function show(RoomType $roomType): RoomTypeResource
    {
        return new RoomTypeResource($roomType->load(['amenities', 'photos']));
    }

    public function update(UpdateRoomTypeRequest $request, RoomType $roomType): RoomTypeResource
    {
        DB::transaction(function () use ($request, $roomType) {
            $roomType->update($this->safeAttributes($request->validated()));
            $roomType->amenities()->sync($request->amenityIds());
        });

        return new RoomTypeResource($roomType->fresh(['amenities', 'photos']));
    }

    public function destroy(Request $request, RoomType $roomType): JsonResponse
    {
        if ($roomType->rooms()->exists()) {
            return $this->error(
                'This room type still has rooms assigned. Archive its rooms first.',
                422,
            );
        }

        $roomType->amenities()->detach();
        foreach ($roomType->photos as $photo) {
            Storage::disk('public')->delete($photo->path);
        }
        $roomType->forceDelete();

        ActivityLogger::log('room_types.deleted', $request->user(), $roomType, ['name' => $roomType->name]);

        return $this->noContent();
    }

    public function uploadPhoto(UploadRoomPhotoRequest $request, RoomType $roomType): JsonResponse
    {
        $path = $request->file('photo')->store("room-types/{$roomType->id}", 'public');

        $photo = $roomType->photos()->create([
            'path' => $path,
            'caption' => $request->validated('caption'),
            'sort_order' => $roomType->photos()->count() + 1,
        ]);

        return $this->created([
            'data' => (new \App\Http\Resources\RoomPhotoResource($photo))->resolve(),
        ]);
    }

    public function deletePhoto(Request $request, RoomType $roomType, int $photo): JsonResponse
    {
        $photo = $roomType->photos()->find($photo);

        if (! $photo) {
            throw (new ModelNotFoundException())->setModel(\App\Models\RoomPhoto::class);
        }

        Storage::disk('public')->delete($photo->path);
        $photo->delete();

        return $this->noContent();
    }

    private function safeAttributes(array $validated): array
    {
        return collect($validated)
            ->except(['amenities'])
            ->when(! isset($validated['color_hex']), fn ($c) => $c->put('color_hex', '#c8a24b'))
            ->all();
    }

    private function amenityIds(): array
    {
        return Amenity::whereIn('id', $this->validated('amenities') ?? [])->pluck('id')->all();
    }
}
