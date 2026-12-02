<?php

namespace App\Http\Requests;

use App\Support\RoomStatus as Status;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Explicit status endpoint — the only path that changes lifecycle states. */
class TransitionRoomStatusRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'status' => ['required', Rule::in(Status::all())],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }
}
