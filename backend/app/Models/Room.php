<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use App\Support\RoomStatus;

class Room extends Model
{
    /** @use HasFactory<\Database\Factories\RoomFactory> */
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'room_type_id',
        'number',
        'floor',
        'status',
        'status_note',
        'description',
        'is_active',
        'status_changed_at',
        'last_cleaned_at',
    ];

    protected $casts = [
        'floor' => 'integer',
        'is_active' => 'boolean',
        'status_changed_at' => 'datetime',
        'last_cleaned_at' => 'datetime',
    ];

    public function roomType()
    {
        return $this->belongsTo(RoomType::class);
    }

    public function housekeepingTasks()
    {
        return $this->hasMany(HousekeepingTask::class);
    }

    public function maintenanceRequests()
    {
        return $this->hasMany(MaintenanceRequest::class);
    }

    public function reservationRooms()
    {
        return $this->hasMany(ReservationRoom::class);
    }

    public function isMaintainable(): bool
    {
        return $this->status === RoomStatus::MAINTENANCE;
    }

    public function isBookable(): bool
    {
        return $this->status !== RoomStatus::MAINTENANCE && $this->is_active;
    }
}
