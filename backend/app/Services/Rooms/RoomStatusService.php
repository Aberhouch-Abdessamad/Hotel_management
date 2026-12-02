<?php

namespace App\Services\Rooms;

use App\Events\RoomStatusChanged;
use App\Models\Room;
use App\Support\ActivityLogger;
use App\Support\RoomStatus as Status;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Single auditable gateway for room status transitions.
 * Reservation, front-desk, housekeeping and maintenance flows all funnel
 * through this service, so lifecycle rules cannot drift per module.
 */
class RoomStatusService
{
    /**
     * @throws ValidationException when the transition is not allowed
     */
    public function transition(Room $room, string $to, ?string $note = null, ?int $userId = null): Room
    {
        if ($to === $room->status) {
            return $room; // idempotent no-op
        }

        $data = ['to' => $to, 'note' => $note];
        validator($data, [
            'to' => [
                'required',
                'string',
                Rule::in(Status::all()),
            ],
            'note' => ['nullable', 'string', 'max:500'],
        ])->validate();

        $allowed = Status::transitions($room->status);

        if (! in_array($to, $allowed, true)) {
            throw ValidationException::withMessages([
                'status' => [sprintf(
                    'A room in "%s" cannot move to "%s". Allowed: %s.',
                    Status::label($room->status),
                    Status::label($to),
                    implode(', ', array_map(fn ($s) => Status::label($s), $allowed)) ?: 'none',
                )],
            ]);
        }

        $from = $room->status;

        $room->forceFill([
            'status' => $to,
            'status_note' => $note,
            'status_changed_at' => now(),
        ])->save();

        ActivityLogger::log('rooms.status_changed', \App\Models\User::find($userId), $room, [
            'room_number' => $room->number,
            'from' => $from,
            'to' => $to,
            'note' => $note,
        ]);

        try {
            broadcast(new RoomStatusChanged($room->fresh()))->toOthers();
        } catch (\Throwable $e) {
            report($e); // realtime is best-effort; the transition itself stands
        }

        return $room->fresh();
    }
}
