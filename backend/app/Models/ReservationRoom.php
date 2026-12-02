<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ReservationRoom extends Model
{
    protected $fillable = [
        'reservation_id', 'room_id', 'room_type_id', 'check_in_date', 'check_out_date',
        'nights', 'nightly_rates', 'subtotal', 'is_blocking',
    ];

    protected $casts = [
        'check_in_date' => 'date:Y-m-d',
        'check_out_date' => 'date:Y-m-d',
        'nights' => 'integer',
        'nightly_rates' => 'array',
        'subtotal' => 'decimal:2',
        'is_blocking' => 'boolean',
    ];

    public function reservation()
    {
        return $this->belongsTo(Reservation::class);
    }

    public function room()
    {
        return $this->belongsTo(Room::class)->withTrashed();
    }

    public function roomType()
    {
        return $this->belongsTo(RoomType::class)->withTrashed();
    }
}
