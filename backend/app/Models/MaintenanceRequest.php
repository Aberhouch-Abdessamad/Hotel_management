<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class MaintenanceRequest extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'reference', 'room_id', 'location', 'title', 'description', 'category', 'priority',
        'status', 'blocks_room', 'reported_by', 'assigned_to', 'housekeeping_task_id',
        'assigned_at', 'started_at', 'completed_at', 'verified_at', 'verified_by',
        'resolution_notes', 'parts_cost', 'labor_cost',
    ];

    protected $casts = [
        'blocks_room' => 'boolean',
        'assigned_at' => 'datetime',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
        'verified_at' => 'datetime',
        'parts_cost' => 'decimal:2',
        'labor_cost' => 'decimal:2',
    ];

    public function room()
    {
        return $this->belongsTo(Room::class)->withTrashed();
    }

    public function reporter()
    {
        return $this->belongsTo(User::class, 'reported_by')->withTrashed();
    }

    public function assignee()
    {
        return $this->belongsTo(User::class, 'assigned_to')->withTrashed();
    }

    public function verifier()
    {
        return $this->belongsTo(User::class, 'verified_by')->withTrashed();
    }

    public function totalCost(): float
    {
        return round((float) $this->parts_cost + (float) $this->labor_cost, 2);
    }
}
