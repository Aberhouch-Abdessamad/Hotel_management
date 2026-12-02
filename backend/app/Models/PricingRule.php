<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class PricingRule extends Model
{
    use SoftDeletes;

    public const TYPES = ['seasonal', 'weekend', 'special_date', 'occupancy'];

    protected $fillable = [
        'name', 'type', 'room_type_id', 'start_date', 'end_date', 'days_of_week',
        'min_occupancy', 'adjustment_type', 'adjustment_value', 'priority', 'is_active',
    ];

    protected $casts = [
        'start_date' => 'date:Y-m-d',
        'end_date' => 'date:Y-m-d',
        'days_of_week' => 'array',
        'min_occupancy' => 'integer',
        'adjustment_value' => 'decimal:2',
        'priority' => 'integer',
        'is_active' => 'boolean',
    ];

    public function roomType()
    {
        return $this->belongsTo(RoomType::class);
    }
}
