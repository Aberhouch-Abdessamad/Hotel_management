<?php

namespace App\Http\Requests;

class UpdateGuestRequest extends StoreGuestRequest
{
    public function rules(): array
    {
        $rules = parent::rules();

        unset($rules['id_type'], $rules['initial_preference']);

        return $rules;
    }
}
