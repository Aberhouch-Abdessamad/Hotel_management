<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\ReasonRequest;
use App\Http\Requests\ServiceOrderRequest;
use App\Http\Requests\ServiceRequest;
use App\Http\Resources\ServiceOrderResource;
use App\Http\Resources\ServiceResource;
use App\Models\Reservation;
use App\Models\Service;
use App\Models\ServiceOrder;
use App\Services\Services\ServiceOrderService;
use App\Support\ActivityLogger;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ServiceController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly ServiceOrderService $orders)
    {
    }

    public function index(Request $request): JsonResource
    {
        return ServiceResource::collection(
            Service::query()->withCount('orders')
                ->when($request->boolean('active_only'), fn ($q) => $q->where('is_active', true))
                ->when($request->filled('category'), fn ($q) => $q->where('category', $request->string('category')))
                ->orderBy('category')->orderBy('name')->get()
        );
    }

    public function store(ServiceRequest $request): JsonResponse
    {
        $service = Service::create($request->validated() + ['unit' => $request->validated('unit') ?? 'item']);
        AuditLogger::record('services', $service->id, 'create', null, $service->toArray(), null, $request->user());
        ActivityLogger::log('services.created', $request->user(), $service, ['name' => $service->name]);

        return $this->created(['data' => (new ServiceResource($service))->resolve()]);
    }

    public function update(ServiceRequest $request, Service $service): ServiceResource
    {
        $before = $service->toArray();
        $service->update($request->validated());
        // Price changes never touch orders already posted (price frozen on the order).
        AuditLogger::record('services', $service->id, 'update', $before, $service->fresh()->toArray(), null, $request->user());

        return new ServiceResource($service);
    }

    public function destroy(Request $request, Service $service): JsonResponse
    {
        AuditLogger::record('services', $service->id, 'archive', $service->toArray(), null, null, $request->user());
        $service->delete();

        return $this->noContent();
    }

    public function orders(Request $request): JsonResource
    {
        $orders = ServiceOrder::query()->with(['service', 'room', 'reservation.guest', 'orderedBy'])
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')))
            ->when($request->filled('reservation_id'), fn ($q) => $q->where('reservation_id', $request->integer('reservation_id')))
            ->when($request->filled('category'), fn ($q) => $q->whereHas('service', fn ($s) => $s->where('category', $request->string('category'))))
            ->latest('id')
            ->paginate((int) $request->input('per_page', 20));

        return $this->paginated($orders, ServiceOrderResource::class);
    }

    public function order(ServiceOrderRequest $request): JsonResponse
    {
        $reservation = Reservation::query()->findOrFail($request->validated('reservation_id'));
        $order = $this->orders->create($reservation, $request->validated(), $request->user());

        return $this->created(['data' => (new ServiceOrderResource($order))->resolve()]);
    }

    public function deliver(Request $request, ServiceOrder $order): ServiceOrderResource
    {
        return new ServiceOrderResource($this->orders->deliver($order, $request->user()));
    }

    public function cancelOrder(ReasonRequest $request, ServiceOrder $order): ServiceOrderResource
    {
        return new ServiceOrderResource($this->orders->cancel($order, $request->validated('reason'), $request->user()));
    }
}
