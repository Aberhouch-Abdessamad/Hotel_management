<?php

namespace App\Models;

use App\Support\InvoiceStatus;
use Illuminate\Database\Eloquent\Model;

class Invoice extends Model
{
    protected $fillable = [
        'number', 'reservation_id', 'guest_id', 'status', 'subtotal', 'discount_amount',
        'tax_rate', 'tax_amount', 'total_amount', 'paid_amount', 'balance_due', 'issued_at',
        'due_date', 'cancelled_at', 'cancellation_reason', 'notes', 'created_by',
    ];

    protected $casts = [
        'subtotal' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'tax_rate' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'paid_amount' => 'decimal:2',
        'balance_due' => 'decimal:2',
        'issued_at' => 'datetime',
        'due_date' => 'date:Y-m-d',
        'cancelled_at' => 'datetime',
    ];

    public function reservation()
    {
        return $this->belongsTo(Reservation::class)->withTrashed();
    }

    public function guest()
    {
        return $this->belongsTo(Guest::class)->withTrashed();
    }

    public function items()
    {
        return $this->hasMany(InvoiceItem::class)->orderBy('service_date')->orderBy('id');
    }

    public function payments()
    {
        return $this->hasMany(Payment::class)->orderBy('paid_at');
    }

    public function isEditable(): bool
    {
        return $this->status === InvoiceStatus::DRAFT;
    }
}
