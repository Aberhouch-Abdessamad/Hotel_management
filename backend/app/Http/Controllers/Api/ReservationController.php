<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\AvailabilityRequest;
use App\Http\Requests\MoveReservationRequest;
use App\Http\Requests\PaymentRequest;
use App\Http\Requests\QuoteRequest;
use App\Http\Requests\ReasonRequest;
use App\Http\Requests\StoreReservationRequest;
use App\Http\Requests\UpdateReservationRequest;
use App\Http\Resources\InvoiceResource;
use App\Http\Resources\PaymentResource;
use App\Http\Resources\ReservationResource;
use App\Models\Reservation;
use App\Models\ReservationRoom;
use App\Models\Room;
use App\Services\Billing\BillingService;
use App\Services\FrontDesk\FrontDeskService;
use App\Services\Pricing\PricingService;
use App\Services\Reservations\AvailabilityService;
use App\Services\Reservations\ReservationService;
use App\Support\ReservationStatus;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Thin HTTP layer over the reservation engine: validation lives in Form
 * Requests, rules and transactions live in ReservationService.
 */
class ReservationController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly ReservationService $service)
    {
    }

    public function index(Request $request): JsonResource
    {
        $request->validate([
            'status' => ['nullable', 'string'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'per_page' => ['nullable', 'integer', 'max:100'],
        ]);

        $query = Reservation::query()
            ->with(['guest', 'rooms.room', 'rooms.roomType', 'payments', 'invoice'])
            ->when($request->filled('status'), fn ($q) => $q->whereIn('status', explode(',', (string) $request->input('status'))))
            ->when($request->filled('source'), fn ($q) => $q->where('source', $request->string('source')))
            ->when($request->filled('guest_id'), fn ($q) => $q->where('guest_id', $request->integer('guest_id')))
            ->when($request->filled('search'), function ($q) use ($request) {
                $s = $request->string('search');
                $q->where(fn ($w) => $w->where('reference', 'like', "%{$s}%")
                    ->orWhereHas('guest', fn ($g) => $g->where('full_name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%"))
                    ->orWhereHas('rooms.room', fn ($r) => $r->where('number', $s)));
            })
            // Stays overlapping the window.
            ->when($request->filled('from'), fn ($q) => $q->whereDate('check_out_date', '>', $request->input('from')))
            ->when($request->filled('to'), fn ($q) => $q->whereDate('check_in_date', '<=', $request->input('to')));

        $sort = $request->input('sort', 'check_in_date');
        $query->orderBy(in_array($sort, ['check_in_date', 'created_at', 'total_amount'], true) ? $sort : 'check_in_date', $request->input('dir') === 'asc' ? 'asc' : 'desc');

        return $this->paginated($query->paginate((int) $request->input('per_page', 20)), ReservationResource::class);
    }

    public function show(Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->fresh($reservation));
    }

    public function store(StoreReservationRequest $request): JsonResponse
    {
        $reservation = $this->service->create($request->payload(), $request->user());

        return $this->created(['data' => (new ReservationResource($reservation))->resolve()]);
    }

    public function update(UpdateReservationRequest $request, Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->update($reservation, $request->validated(), $request->user()));
    }

    public function move(MoveReservationRequest $request, Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->move(
            $reservation,
            (int) $request->validated('reservation_room_id'),
            (int) $request->validated('room_id'),
            $request->validated('check_in'),
            $request->user(),
        ));
    }

    public function confirm(Request $request, Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->confirm($reservation, $request->user()));
    }

    public function cancel(ReasonRequest $request, Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->cancel($reservation, $request->validated('reason'), $request->user()));
    }

    public function noShow(Request $request, Reservation $reservation): ReservationResource
    {
        return new ReservationResource($this->service->markNoShow($reservation, $request->user()));
    }

    public function availability(AvailabilityRequest $request, AvailabilityService $availability): JsonResponse
    {
        [$in, $out] = $this->service->parseStay($request->validated('check_in'), $request->validated('check_out'), true);

        return response()->json(['data' => $availability->search(
            $in,
            $out,
            $request->validated('room_type_id'),
            (int) ($request->validated('guests') ?? 1),
            $request->validated('exclude_reservation_id'),
        )]);
    }

    public function quote(QuoteRequest $request, PricingService $pricing): JsonResponse
    {
        [$in, $out] = $this->service->parseStay($request->validated('check_in'), $request->validated('check_out'), true);
        $rooms = Room::query()->with('roomType')->whereIn('id', $request->validated('room_ids'))->get();

        return response()->json(['data' => $pricing->quote(
            $rooms, $in, $out,
            $request->validated('discount_code'),
            $request->validated('manual_discount'),
        )]);
    }

    public function deposit(PaymentRequest $request, Reservation $reservation, BillingService $billing): JsonResponse
    {
        abort_unless($request->user()->can('billing.manage') || $request->user()->can('reservations.manage'), 403);
        $payment = $billing->recordDeposit($reservation, $request->payload('dep'), $request->user());

        return $this->created(['data' => (new PaymentResource($payment))->resolve()]);
    }

    public function folio(Request $request, Reservation $reservation, FrontDeskService $frontDesk): JsonResponse
    {
        abort_unless($request->user()->can('billing.view') || $request->user()->can('frontdesk.checkout'), 403);
        $invoice = $frontDesk->folio($reservation, $request->user());

        return response()->json(['data' => $invoice ? (new InvoiceResource($invoice->load(['items', 'payments.receiver'])))->resolve() : null]);
    }

    /**
     * Visual timeline feed: rooms as rows, stays as blocks, for a window of
     * at most 62 days. Blocks come straight from reservation_rooms.
     */
    public function timeline(Request $request): JsonResponse
    {
        $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'days' => ['nullable', 'integer', 'min:7', 'max:62'],
            'room_type_id' => ['nullable', 'integer'],
            'floor' => ['nullable', 'integer'],
            'room_status' => ['nullable', 'string'],
        ]);

        $from = CarbonImmutable::parse($request->input('from'))->startOfDay();
        $to = $from->addDays((int) $request->input('days', 21));

        $rooms = Room::query()->with('roomType:id,name,color_hex,base_price,max_occupancy')
            ->where('is_active', true)
            ->when($request->filled('room_type_id'), fn ($q) => $q->where('room_type_id', $request->integer('room_type_id')))
            ->when($request->filled('floor'), fn ($q) => $q->where('floor', $request->integer('floor')))
            ->when($request->filled('room_status'), fn ($q) => $q->where('status', $request->string('room_status')))
            ->orderBy('floor')->orderBy('number')->get();

        $statuses = $request->filled('status')
            ? explode(',', (string) $request->input('status'))
            : [ReservationStatus::PENDING, ReservationStatus::CONFIRMED, ReservationStatus::CHECKED_IN, ReservationStatus::CHECKED_OUT];

        $blocks = ReservationRoom::query()
            ->with(['reservation.guest:id,full_name'])
            ->whereIn('room_id', $rooms->pluck('id'))
            ->where('check_in_date', '<', $to->toDateString())
            ->where('check_out_date', '>', $from->toDateString())
            ->whereHas('reservation', fn ($q) => $q->whereIn('status', $statuses))
            ->get()
            ->map(fn (ReservationRoom $l) => [
                'id' => $l->id,
                'reservation_id' => $l->reservation_id,
                'reference' => $l->reservation->reference,
                'guest' => $l->reservation->guest?->full_name,
                'status' => $l->reservation->status,
                'room_id' => $l->room_id,
                'check_in_date' => $l->check_in_date->toDateString(),
                'check_out_date' => $l->check_out_date->toDateString(),
                'nights' => $l->nights,
                'adults' => $l->reservation->adults,
                'children' => $l->reservation->children,
                'movable' => in_array($l->reservation->status, ReservationStatus::MODIFIABLE, true),
            ])->values();

        return response()->json(['data' => [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'rooms' => $rooms->map(fn (Room $r) => [
                'id' => $r->id,
                'number' => $r->number,
                'floor' => $r->floor,
                'status' => $r->status,
                'room_type' => ['id' => $r->roomType->id, 'name' => $r->roomType->name, 'color_hex' => $r->roomType->color_hex, 'max_occupancy' => $r->roomType->max_occupancy],
            ])->values(),
            'blocks' => $blocks,
        ]]);
    }

    public function history(Reservation $reservation): JsonResponse
    {
        return response()->json(['data' => $reservation->statusHistory()->with('user')->get()->map(fn ($h) => [
            'from' => $h->from_status, 'to' => $h->to_status, 'note' => $h->note, 'user' => $h->user?->name, 'at' => $h->created_at?->toIso8601String(),
        ])]);
    }
}
