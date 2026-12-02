<?php

namespace App\Http\Requests;

use App\Support\TaskStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class HousekeepingTaskRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'room_id' => ['required', 'integer', 'exists:rooms,id'],
            'type' => ['required', Rule::in(TaskStatus::HK_TYPES)],
            'priority' => ['nullable', Rule::in(TaskStatus::PRIORITIES)],
            'scheduled_for' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today'],
            'requires_inspection' => ['nullable', 'boolean'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
