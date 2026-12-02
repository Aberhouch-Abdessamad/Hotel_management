<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Payment extends Model
{
    public const TYPES = ['deposit', 'payment', 'refund'];
    public const METHODS = ['cash', 'card', 'bank_transfer', 'mobile', 'other'];

    protected $fillable = [
        'reservation_id', 'invoice_id', 'type', 'method', 'amount', 'reference',
        'idempotency_key', 'refunds_payment_id', 'notes', 'received_by', 'paid_at',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'paid_at' => 'datetime',
    ];

    public function reservation()
    {
        return $this->belongsTo(Reservation::class)->withTrashed();
    }

    public function invoice()
    {
        return $this->belongsTo(Invoice::class);
    }

    public function receiver()
    {
        return $this->belongsTo(User::class, 'received_by')->withTrashed();
    }

    public function signedAmount(): float
    {
        return $this->type === 'refund' ? -(float) $this->amount : (float) $this->amount;
    }
}
