<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class RoomType extends Model
{
    /** @use HasFactory<\Database\Factories\RoomTypeFactory> */
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'name',
        'slug',
        'description',
        'base_occupancy',
        'max_occupancy',
        'base_price',
        'size_sqm',
        'bed_configuration',
        'color_hex',
        'is_active',
    ];

    protected $casts = [
        'base_price' => 'decimal:2',
        'size_sqm' => 'integer',
        'base_occupancy' => 'integer',
        'max_occupancy' => 'integer',
        'is_active' => 'boolean',
    ];

    public function rooms()
    {
        return $this->hasMany(Room::class);
    }

    public function amenities()
    {
        return $this->belongsToMany(Amenity::class, 'amenity_room_type');
    }

    public function photos()
    {
        return $this->hasMany(RoomPhoto::class)->orderBy('sort_order');
    }
}
