<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\MaintenanceRequestRequest;
use App\Http\Requests\ReasonRequest;
use App\Http\Resources\MaintenanceRequestResource;
use App\Models\MaintenanceRequest;
use App\Models\User;
use App\Services\Operations\MaintenanceService;
use App\Support\TaskStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class MaintenanceController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly MaintenanceService $service)
    {
    }

    public function index(Request $request): JsonResource
    {
        $user = $request->user();
        $rows = MaintenanceRequest::query()->with(['room', 'reporter', 'assignee', 'verifier'])
            ->when(! $user->can('maintenance.view'), fn ($q) => $q->where(fn ($w) => $w->where('assigned_to', $user->id)
                ->orWhere(fn ($p) => $p->where('status', TaskStatus::MT_OPEN)->whereNull('assigned_to'))))
            ->when($request->filled('status'), fn ($q) => $q->whereIn('status', explode(',', (string) $request->input('status'))))
            ->when(! $request->filled('status') && ! $request->boolean('include_closed'), fn ($q) => $q->whereIn('status', TaskStatus::MT_ACTIVE))
            ->when($request->filled('priority'), fn ($q) => $q->where('priority', $request->string('priority')))
            ->when($request->filled('room_id'), fn ($q) => $q->where('room_id', $request->integer('room_id')))
            ->when($request->filled('search'), fn ($q) => $q->where(fn ($w) => $w->where('title', 'like', '%'.$request->string('search').'%')->orWhere('reference', 'like', '%'.$request->string('search').'%')))
            ->orderByRaw("CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END")
            ->latest('id')
            ->paginate((int) $request->input('per_page', 50));

        return $this->paginated($rows, MaintenanceRequestResource::class);
    }

    public function store(MaintenanceRequestRequest $request): JsonResponse
    {
        abort_unless($request->user()->can('maintenance.request') || $request->user()->can('maintenance.manage'), 403);

        return $this->created(['data' => (new MaintenanceRequestResource($this->service->create($request->validated(), $request->user())))->resolve()]);
    }

    public function assign(Request $request, MaintenanceRequest $maintenance): MaintenanceRequestResource
    {
        $request->validate(['assigned_to' => ['required', 'integer', 'exists:users,id']]);

        return new MaintenanceRequestResource($this->service->assign($maintenance, $request->integer('assigned_to'), $request->user()));
    }

    public function start(Request $request, MaintenanceRequest $maintenance): MaintenanceRequestResource
    {
        Gate::authorize('work', $maintenance);

        return new MaintenanceRequestResource($this->service->start($maintenance, $request->user()));
    }

    public function complete(Request $request, MaintenanceRequest $maintenance): MaintenanceRequestResource
    {
        Gate::authorize('work', $maintenance);
        $data = $request->validate([
            'resolution_notes' => ['required', 'string', 'min:3', 'max:2000'],
            'parts_cost' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'labor_cost' => ['nullable', 'numeric', 'min:0', 'max:100000'],
        ]);

        return new MaintenanceRequestResource($this->service->complete($maintenance, $data, $request->user()));
    }

    public function verify(Request $request, MaintenanceRequest $maintenance): MaintenanceRequestResource
    {
        Gate::authorize('verify', $maintenance);
        $request->validate([
            'approved' => ['required', 'boolean'],
            'notes' => [Rule::requiredIf(! $request->boolean('approved')), 'nullable', 'string', 'max:1000'],
        ]);

        return new MaintenanceRequestResource($this->service->verify($maintenance, $request->boolean('approved'), $request->input('notes'), $request->user()));
    }

    public function cancel(ReasonRequest $request, MaintenanceRequest $maintenance): MaintenanceRequestResource
    {
        return new MaintenanceRequestResource($this->service->cancel($maintenance, $request->validated('reason'), $request->user()));
    }

    public function technicians(): JsonResponse
    {
        $techs = User::query()->where('is_active', true)->permission('maintenance.execute')->orderBy('name')->get()
            ->reject(fn (User $u) => $u->can('maintenance.manage'))->values();
        $load = MaintenanceRequest::query()->whereIn('status', [TaskStatus::MT_ASSIGNED, TaskStatus::MT_IN_PROGRESS])
            ->selectRaw('assigned_to, COUNT(*) as c')->groupBy('assigned_to')->pluck('c', 'assigned_to');

        return response()->json(['data' => $techs->map(fn ($u) => ['id' => $u->id, 'name' => $u->name, 'open_tasks' => (int) ($load[$u->id] ?? 0)])]);
    }
}
