<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\CheckInRequest;
use App\Http\Requests\CheckOutRequest;
use App\Http\Requests\WalkInRequest;
use App\Http\Resources\InvoiceResource;
use App\Http\Resources\ReservationResource;
use App\Models\Reservation;
use App\Services\FrontDesk\FrontDeskService;
use Illuminate\Http\JsonResponse;

class FrontDeskController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly FrontDeskService $service)
    {
    }

    public function board(): JsonResponse
    {
        $board = $this->service->board();

        return response()->json(['data' => array_map(
            fn ($rows) => ReservationResource::collection($rows)->resolve(),
            $board,
        )]);
    }

    public function checkIn(CheckInRequest $request, Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->checkIn($reservation, $request->validated(), $request->user()));
    }

    public function walkIn(WalkInRequest $request): JsonResponse
    {
        $data = $request->validated();
        if (! empty($data['deposit']['amount']) && $request->header('Idempotency-Key')) {
            $data['deposit']['idempotency_key'] = 'wi:'.$request->header('Idempotency-Key');
        }

        return $this->created(['data' => (new ReservationResource($this->service->walkIn($data, $request->user())))->resolve()]);
    }

    public function checkoutPreview(\Illuminate\Http\Request $request, Reservation $reservation): JsonResponse
    {
        $preview = $this->service->checkoutPreview($reservation, $request->user());

        return response()->json(['data' => [
            'invoice' => (new InvoiceResource($preview['invoice']))->resolve(),
            'early_departure' => $preview['early_departure'],
            'booked_check_out' => $preview['booked_check_out'],
            'charged_check_out' => $preview['charged_check_out'],
        ]]);
    }

    public function checkOut(CheckOutRequest $request, Reservation $reservation): JsonResponse
    {
        $result = $this->service->checkOut($reservation, $request->payload(), $request->user());

        return response()->json(['data' => [
            'reservation' => (new ReservationResource($result['reservation']))->resolve(),
            'invoice' => (new InvoiceResource($result['invoice']))->resolve(),
        ]]);
    }
}
