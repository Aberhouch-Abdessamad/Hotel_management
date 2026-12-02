<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class RoomPhoto extends Model
{
    /** @use HasFactory<\Database\Factories\RoomPhotoFactory> */
    use HasFactory;

    protected $fillable = ['room_type_id', 'path', 'caption', 'sort_order'];

    protected $casts = ['sort_order' => 'integer'];

    public function roomType()
    {
        return $this->belongsTo(RoomType::class);
    }
}
