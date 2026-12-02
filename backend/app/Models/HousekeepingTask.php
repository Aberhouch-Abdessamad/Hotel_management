<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class HousekeepingTask extends Model
{
    protected $fillable = [
        'room_id', 'reservation_id', 'type', 'priority', 'status', 'requires_inspection',
        'scheduled_for', 'assigned_to', 'assigned_at', 'started_at', 'completed_at',
        'inspected_at', 'inspected_by', 'inspection_failures', 'notes', 'created_by',
    ];

    protected $casts = [
        'requires_inspection' => 'boolean',
        'scheduled_for' => 'date:Y-m-d',
        'assigned_at' => 'datetime',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
        'inspected_at' => 'datetime',
        'inspection_failures' => 'integer',
    ];

    public function room()
    {
        return $this->belongsTo(Room::class)->withTrashed();
    }

    public function reservation()
    {
        return $this->belongsTo(Reservation::class)->withTrashed();
    }

    public function assignee()
    {
        return $this->belongsTo(User::class, 'assigned_to')->withTrashed();
    }

    public function inspector()
    {
        return $this->belongsTo(User::class, 'inspected_by')->withTrashed();
    }
}
