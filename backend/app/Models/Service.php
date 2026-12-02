<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Service extends Model
{
    use SoftDeletes;

    public const CATEGORIES = ['restaurant', 'room_service', 'laundry', 'spa', 'transportation', 'other'];

    protected $fillable = ['name', 'category', 'description', 'price', 'unit', 'is_active'];

    protected $casts = [
        'price' => 'decimal:2',
        'is_active' => 'boolean',
    ];

    public function orders()
    {
        return $this->hasMany(ServiceOrder::class);
    }
}
