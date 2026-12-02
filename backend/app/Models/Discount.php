<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Discount extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'code', 'name', 'type', 'value', 'min_nights', 'valid_from', 'valid_to',
        'max_uses', 'times_used', 'is_active',
    ];

    protected $casts = [
        'value' => 'decimal:2',
        'min_nights' => 'integer',
        'valid_from' => 'date:Y-m-d',
        'valid_to' => 'date:Y-m-d',
        'max_uses' => 'integer',
        'times_used' => 'integer',
        'is_active' => 'boolean',
    ];
}
