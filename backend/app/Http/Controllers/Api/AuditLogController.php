<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Resources\AuditLogResource;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AuditLogController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResource
    {
        $logs = AuditLog::query()->with('user')
            ->when($request->filled('entity'), fn ($q) => $q->where('entity', $request->string('entity')))
            ->when($request->filled('entity_id'), fn ($q) => $q->where('entity_id', (string) $request->input('entity_id')))
            ->when($request->filled('action'), fn ($q) => $q->where('action', $request->string('action')))
            ->latest('created_at')->latest('id')
            ->paginate((int) $request->input('per_page', 30));

        return $this->paginated($logs, AuditLogResource::class);
    }
}
