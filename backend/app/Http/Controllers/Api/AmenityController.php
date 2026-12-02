<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreAmenityRequest;
use App\Models\Amenity;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AmenityController extends Controller
{
    use ApiResponse;

    public function index(): JsonResource
    {
        return \App\Http\Resources\AmenityResource::collection(
            Amenity::query()->orderBy('name')->get()
        );
    }

    public function store(StoreAmenityRequest $request): JsonResponse
    {
        $amenity = Amenity::create($request->validated());

        return $this->created([
            'data' => (new \App\Http\Resources\AmenityResource($amenity))->resolve(),
        ]);
    }

    public function destroy(Request $request, Amenity $amenity): JsonResponse
    {
        // Detach from all room types rather than cascade; amenities are
        // reference data and history stays intact.
        $amenity->roomTypes()->detach();
        $amenity->delete();

        return $this->noContent();
    }
}
