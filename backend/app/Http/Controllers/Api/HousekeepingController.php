<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\HousekeepingTaskRequest;
use App\Http\Resources\HousekeepingTaskResource;
use App\Http\Resources\MaintenanceRequestResource;
use App\Models\HousekeepingTask;
use App\Models\User;
use App\Services\Operations\HousekeepingService;
use App\Services\Operations\MaintenanceService;
use App\Support\TaskStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class HousekeepingController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly HousekeepingService $service)
    {
    }

    public function index(Request $request): JsonResource
    {
        $user = $request->user();
        $tasks = HousekeepingTask::query()->with(['room.roomType', 'assignee', 'inspector', 'reservation'])
            // Housekeepers see their own queue plus the open pool to pick from.
            ->when(! $user->can('housekeeping.view'), fn ($q) => $q->where(fn ($w) => $w->where('assigned_to', $user->id)
                ->orWhere(fn ($p) => $p->where('status', TaskStatus::HK_PENDING)->whereNull('assigned_to'))))
            ->when($request->filled('status'), fn ($q) => $q->whereIn('status', explode(',', (string) $request->input('status'))))
            ->when($request->filled('assigned_to'), fn ($q) => $q->where('assigned_to', $request->integer('assigned_to')))
            ->when($request->boolean('mine'), fn ($q) => $q->where('assigned_to', $user->id))
            ->when($request->filled('date'), fn ($q) => $q->whereDate('scheduled_for', $request->input('date')))
            ->when(! $request->filled('status') && ! $request->boolean('include_closed'), fn ($q) => $q->where(fn ($w) => $w
                ->whereIn('status', [...TaskStatus::HK_OPEN, TaskStatus::HK_COMPLETED])
                ->orWhereDate('inspected_at', today())))
            ->orderByRaw("CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END")
            ->orderBy('scheduled_for')->orderBy('id')
            ->paginate((int) $request->input('per_page', 100));

        return $this->paginated($tasks, HousekeepingTaskResource::class);
    }

    public function store(HousekeepingTaskRequest $request): JsonResponse
    {
        $task = $this->service->create($request->validated(), $request->user());

        return $this->created(['data' => (new HousekeepingTaskResource($task->load(['room.roomType', 'assignee'])))->resolve()]);
    }

    public function assign(Request $request, HousekeepingTask $task): HousekeepingTaskResource
    {
        $request->validate(['assigned_to' => ['required', 'integer', 'exists:users,id']]);

        return new HousekeepingTaskResource($this->service->assign($task, $request->integer('assigned_to'), $request->user()));
    }

    public function start(Request $request, HousekeepingTask $task): HousekeepingTaskResource
    {
        Gate::authorize('work', $task);

        return new HousekeepingTaskResource($this->service->start($task, $request->user()));
    }

    public function complete(Request $request, HousekeepingTask $task): HousekeepingTaskResource
    {
        Gate::authorize('work', $task);
        $request->validate(['notes' => ['nullable', 'string', 'max:1000']]);

        return new HousekeepingTaskResource($this->service->complete($task, $request->input('notes'), $request->user()));
    }

    public function inspect(Request $request, HousekeepingTask $task): HousekeepingTaskResource
    {
        Gate::authorize('inspect', $task);
        $request->validate([
            'passed' => ['required', 'boolean'],
            'notes' => [Rule::requiredIf(! $request->boolean('passed')), 'nullable', 'string', 'max:1000'],
        ]);

        return new HousekeepingTaskResource($this->service->inspect($task, $request->boolean('passed'), $request->input('notes'), $request->user()));
    }

    /** Housekeeper flags a defect found while cleaning. */
    public function reportIssue(Request $request, HousekeepingTask $task, MaintenanceService $maintenance): JsonResponse
    {
        Gate::authorize('work', $task);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['required', Rule::in(TaskStatus::MT_CATEGORIES)],
            'priority' => ['required', Rule::in(TaskStatus::PRIORITIES)],
            'blocks_room' => ['boolean'],
        ]);

        $request_ = $maintenance->create($data + ['room_id' => $task->room_id, 'housekeeping_task_id' => $task->id], $request->user());

        return $this->created(['data' => (new MaintenanceRequestResource($request_))->resolve()]);
    }

    public function staff(): JsonResponse
    {
        // The cleaning team: executors who are not supervisors/admins.
        $staff = User::query()->where('is_active', true)->permission('housekeeping.execute')->orderBy('name')->get()
            ->reject(fn (User $u) => $u->can('housekeeping.manage'))->values();
        $load = HousekeepingTask::query()->whereIn('status', TaskStatus::HK_OPEN)->whereIn('assigned_to', $staff->pluck('id'))
            ->selectRaw('assigned_to, COUNT(*) as c')->groupBy('assigned_to')->pluck('c', 'assigned_to');

        return response()->json(['data' => $staff->map(fn ($u) => ['id' => $u->id, 'name' => $u->name, 'open_tasks' => (int) ($load[$u->id] ?? 0)])]);
    }
}
