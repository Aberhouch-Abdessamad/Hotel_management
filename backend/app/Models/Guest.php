<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Guest extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'full_name',
        'email',
        'phone',
        'id_type',
        'id_number',
        'nationality',
        'date_of_birth',
        'dedup_key',
    ];

    protected $casts = [
        'date_of_birth' => 'date:Y-m-d',
    ];

    public function notes()
    {
        return $this->hasMany(GuestNote::class);
    }

    public function reservations()
    {
        return $this->hasMany(Reservation::class);
    }

    public function invoices()
    {
        return $this->hasMany(Invoice::class);
    }

    public function preferences()
    {
        return $this->notes()->where('category', 'preference');
    }
}
