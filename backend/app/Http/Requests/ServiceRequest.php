<?php

namespace App\Http\Requests;

use App\Models\Service;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ServiceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $id = $this->route('service')?->id;

        return [
            'name' => ['required', 'string', 'max:120', Rule::unique('services', 'name')->where('category', $this->input('category'))->ignore($id)],
            'category' => ['required', Rule::in(Service::CATEGORIES)],
            'description' => ['nullable', 'string', 'max:1000'],
            'price' => ['required', 'numeric', 'min:0', 'max:100000'],
            'unit' => ['nullable', 'string', 'max:24'],
            'is_active' => ['boolean'],
        ];
    }
}
