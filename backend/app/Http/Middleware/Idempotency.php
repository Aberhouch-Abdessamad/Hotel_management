<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

/**
 * Duplicate-submission protection for mutating requests.
 *
 * When a client sends `Idempotency-Key`, the first request with that key
 * (per user + route) is processed under a lock; its JSON response is
 * cached for 24h and replayed verbatim for any retry. A concurrent retry
 * while the first is still running gets 409 instead of executing twice.
 * Financial writes additionally persist the key on the payment row.
 */
class Idempotency
{
    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->header('Idempotency-Key');
        if (! $key || ! in_array($request->method(), ['POST', 'PUT', 'PATCH'], true)) {
            return $next($request);
        }

        if (strlen($key) > 80 || ! preg_match('/^[A-Za-z0-9_\-:.]+$/', $key)) {
            return response()->json(['message' => 'Invalid Idempotency-Key header.', 'errors' => null], 400);
        }

        $scope = 'idem:'.($request->user()?->id ?? 'guest').':'.sha1($request->method().$request->path().'|'.$key);

        if ($cached = Cache::get($scope)) {
            return response()->json($cached['body'], $cached['status'])->header('Idempotent-Replayed', 'true');
        }

        $lock = Cache::lock($scope.':lock', 30);
        if (! $lock->get()) {
            return response()->json(['message' => 'This request is already being processed.', 'errors' => null], 409);
        }

        try {
            $response = $next($request);

            if ($response instanceof JsonResponse && $response->getStatusCode() < 500 && $response->getStatusCode() !== 422 && $response->getStatusCode() !== 409) {
                Cache::put($scope, ['status' => $response->getStatusCode(), 'body' => $response->getData(true)], now()->addDay());
            }

            return $response;
        } finally {
            $lock->release();
        }
    }
}
