<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Reservation extends Model
{
    use SoftDeletes;

    public const SOURCES = ['direct', 'phone', 'walk_in', 'website', 'ota', 'corporate'];

    protected $fillable = [
        'reference', 'guest_id', 'status', 'source', 'check_in_date', 'check_out_date',
        'adults', 'children', 'subtotal', 'discount_id', 'discount_type', 'discount_value',
        'discount_amount', 'tax_rate', 'tax_amount', 'total_amount', 'deposit_required',
        'special_requests', 'confirmed_at', 'checked_in_at', 'checked_out_at', 'cancelled_at',
        'cancellation_reason', 'created_by',
    ];

    protected $casts = [
        'check_in_date' => 'date:Y-m-d',
        'check_out_date' => 'date:Y-m-d',
        'adults' => 'integer',
        'children' => 'integer',
        'subtotal' => 'decimal:2',
        'discount_value' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'tax_rate' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'deposit_required' => 'decimal:2',
        'confirmed_at' => 'datetime',
        'checked_in_at' => 'datetime',
        'checked_out_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];

    public function guest()
    {
        return $this->belongsTo(Guest::class)->withTrashed();
    }

    public function rooms()
    {
        return $this->hasMany(ReservationRoom::class);
    }

    public function statusHistory()
    {
        return $this->hasMany(ReservationStatusHistory::class)->orderBy('created_at')->orderBy('id');
    }

    public function invoice()
    {
        return $this->hasOne(Invoice::class);
    }

    public function payments()
    {
        return $this->hasMany(Payment::class);
    }

    public function serviceOrders()
    {
        return $this->hasMany(ServiceOrder::class);
    }

    public function discount()
    {
        return $this->belongsTo(Discount::class)->withTrashed();
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }

    public function nights(): int
    {
        return (int) $this->check_in_date->diffInDays($this->check_out_date);
    }

    /** Net money received against this booking (deposits + payments − refunds). */
    public function netPaid(): float
    {
        $rows = $this->relationLoaded('payments') ? $this->payments : $this->payments()->get();

        return round($rows->sum(fn (Payment $p) => $p->signedAmount()), 2);
    }
}
