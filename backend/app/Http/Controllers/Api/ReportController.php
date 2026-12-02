<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Analytics\DashboardService;
use App\Services\Analytics\ReportService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function __construct(private readonly ReportService $reports)
    {
    }

    public function dashboard(Request $request, DashboardService $dashboard): JsonResponse
    {
        return response()->json(['data' => $dashboard->snapshot($request->user())]);
    }

    public function overview(Request $request): JsonResponse
    {
        $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'granularity' => ['nullable', 'in:day,week,month'],
        ]);

        $from = CarbonImmutable::parse($request->input('from'))->startOfDay();
        $to = CarbonImmutable::parse($request->input('to'))->startOfDay();
        if ($from->diffInDays($to) > 400) {
            return response()->json(['message' => 'Report range is limited to 400 days.', 'errors' => ['to' => ['Range too long.']]], 422);
        }

        return response()->json(['data' => [
            'range' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'performance' => $this->reports->performance($from, $to, $request->input('granularity', 'day')),
            'reservations' => $this->reports->reservations($from, $to),
            'payments' => $this->reports->payments($from, $to),
            'outstanding' => $this->reports->outstanding(),
            'maintenance' => $this->reports->maintenanceCosts($from, $to),
        ]]);
    }
}
