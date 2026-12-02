<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\GuestNoteRequest;
use App\Http\Requests\StoreGuestRequest;
use App\Http\Requests\UpdateGuestRequest;
use App\Http\Resources\GuestResource;
use App\Models\Guest;
use App\Models\GuestNote;
use App\Support\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class GuestController extends Controller
{
    use ApiResponse;

    public function index(Request $request): JsonResource
    {
        $guests = Guest::query()
            ->when($request->filled('search'), function ($q) use ($request) {
                $search = $request->string('search');
                $q->where(function ($q) use ($search) {
                    $q->where('full_name', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%")
                        ->orWhere('id_number', 'like', "%{$search}%");
                });
            })
            ->when($request->filled('nationality'), fn ($q) => $q->where('nationality', $request->string('nationality')))
            ->orderBy('full_name')
            ->paginate((int) $request->input('per_page', 20));

        return $this->paginated($guests, GuestResource::class);
    }

    public function store(StoreGuestRequest $request): JsonResponse
    {
        $guest = DB::transaction(function () use ($request) {
            $guest = Guest::create(array_merge($request->validated(), [
                'dedup_key' => (string) Str::ulid(),
            ]));

            // Seed the profile with an initial preference note when supplied.
            if ($request->filled('initial_preference')) {
                $guest->notes()->create([
                    'category' => 'preference',
                    'content' => substr((string) $request->input('initial_preference'), 0, 1000),
                    'created_by' => $request->user()?->id,
                ]);
            }

            return $guest;
        });

        ActivityLogger::log('guests.created', $request->user(), $guest, ['name' => $guest->full_name]);

        return $this->created([
            'data' => (new GuestResource($guest->load('notes.author')))->resolve(),
        ]);
    }

    public function show(Guest $guest): GuestResource
    {
        return new GuestResource($guest->load(['notes.author']));
    }

    public function update(UpdateGuestRequest $request, Guest $guest): GuestResource
    {
        $guest->update($request->validated());

        return new GuestResource($guest->load(['notes.author']));
    }

    public function destroy(Request $request, Guest $guest): JsonResponse
    {
        // Soft delete keeps historical reservation/folio references intact.
        $guest->delete();

        ActivityLogger::log('guests.archived', $request->user(), $guest, ['name' => $guest->full_name]);

        return $this->noContent();
    }

    public function addNote(GuestNoteRequest $request, Guest $guest): GuestResource
    {
        $guest->notes()->create([
            'category' => $request->validated('category'),
            'content' => $request->validated('content'),
            'created_by' => $request->user()?->id,
        ]);

        return new GuestResource($guest->fresh(['notes.author']));
    }

    public function deleteNote(Request $request, Guest $guest, GuestNote $note): GuestResource
    {
        abort_unless($note->guest_id === $guest->id, 404);

        $note->delete();

        return new GuestResource($guest->fresh(['notes.author']));
    }

    /**
     * Guest 360°: profile + notes + stay aggregates from real reservation data.
     */
    public function profile(Request $request, Guest $guest): JsonResponse
    {
        // Phase 2 ships before the reservation tables exist; the aggregates
        // populate as soon as Phase 3 migrates them. Same code path both ways.
        $stays = Schema::hasTable('reservation_rooms')
            ? DB::table('reservation_rooms')
                ->join('reservations', 'reservations.id', '=', 'reservation_rooms.reservation_id')
                ->join('rooms', 'rooms.id', '=', 'reservation_rooms.room_id')
                ->where('reservations.guest_id', $guest->id)
                ->selectRaw('reservations.id, reservations.reference, reservations.status, reservations.check_in_date, reservations.check_out_date, reservations.total_amount, rooms.number as room_number')
                ->orderByDesc('reservations.check_in_date')
                ->get()
            : collect();

        $totals = Schema::hasTable('invoices')
            ? DB::table('invoices')
                ->join('reservations', 'reservations.id', '=', 'invoices.reservation_id')
                ->where('reservations.guest_id', $guest->id)
                ->selectRaw('COALESCE(SUM(invoices.total_amount),0) as billed, COALESCE(SUM(invoices.paid_amount),0) as paid')
                ->first()
            : (object) ['billed' => 0, 'paid' => 0];

        return response()->json([
            'data' => [
                'guest' => (new GuestResource($guest->load(['notes.author'])))->resolve(),
                'stays' => $stays->map(fn ($s) => [
                    'id' => $s->id,
                    'reference' => $s->reference,
                    'status' => $s->status,
                    'check_in' => $s->check_in_date,
                    'check_out' => $s->check_out_date,
                    'room_number' => $s->room_number,
                    'total_amount' => (float) $s->total_amount,
                ]),
                'lifetime_spend' => (float) $totals->paid,
                'lifetime_billed' => (float) $totals->billed,
            ],
        ]);
    }
}
