<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class InvoiceItem extends Model
{
    public const TYPES = ['accommodation', 'service', 'fee', 'adjustment'];

    protected $fillable = [
        'invoice_id', 'type', 'description', 'service_date', 'quantity', 'unit_price',
        'amount', 'reservation_room_id', 'service_order_id', 'created_by',
    ];

    protected $casts = [
        'service_date' => 'date:Y-m-d',
        'quantity' => 'decimal:2',
        'unit_price' => 'decimal:2',
        'amount' => 'decimal:2',
    ];

    public function invoice()
    {
        return $this->belongsTo(Invoice::class);
    }
}
