<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Amenity extends Model
{
    public $timestamps = false;

    protected $fillable = ['name', 'icon'];

    public function roomTypes()
    {
        return $this->belongsToMany(RoomType::class, 'amenity_room_type');
    }
}
