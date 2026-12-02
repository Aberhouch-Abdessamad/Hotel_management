<?php

namespace App\Concerns;

use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * API surface contract shared by all LUXORA controllers.
 */
trait ApiResponse
{
    /**
     * Laravel's resource collections already serialize paginators with a
     * `data` / `meta` / `links` envelope; keep that single normalized shape.
     */
    protected function paginated(LengthAwarePaginator $paginator, string $resourceClass): JsonResource
    {
        return $resourceClass::collection($paginator);
    }

    protected function created($data): JsonResponse
    {
        return response()->json($data, 201);
    }

    protected function noContent(): JsonResponse
    {
        return response()->json(null, 204);
    }

    protected function error(string $message, int $status = 400, array $errors = []): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'errors' => $errors ?: null,
        ], $status);
    }
}
