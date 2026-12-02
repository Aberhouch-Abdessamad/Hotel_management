<?php

namespace App\Http\Requests;

use App\Support\TaskStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class MaintenanceRequestRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'room_id' => ['nullable', 'integer', 'exists:rooms,id', 'required_without:location'],
            'location' => ['nullable', 'string', 'max:120'],
            'title' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['required', Rule::in(TaskStatus::MT_CATEGORIES)],
            'priority' => ['required', Rule::in(TaskStatus::PRIORITIES)],
            'blocks_room' => ['boolean'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'housekeeping_task_id' => ['nullable', 'integer', 'exists:housekeeping_tasks,id'],
        ];
    }
}
