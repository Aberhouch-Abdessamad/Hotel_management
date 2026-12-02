<?php

namespace App\Http\Requests;

use App\Models\GuestNote;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class GuestNoteRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'category' => ['required', Rule::in(GuestNote::CATEGORIES)],
            'content' => ['required', 'string', 'max:1000'],
        ];
    }
}
