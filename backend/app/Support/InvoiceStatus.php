<?php

namespace App\Support;

final class InvoiceStatus
{
    public const DRAFT = 'draft';
    public const ISSUED = 'issued';
    public const PARTIALLY_PAID = 'partially_paid';
    public const PAID = 'paid';
    public const OVERDUE = 'overdue';
    public const CANCELLED = 'cancelled';

    /** Issued invoices that still expect money. */
    public const OPEN = [self::ISSUED, self::PARTIALLY_PAID, self::OVERDUE];

    public static function all(): array
    {
        return [self::DRAFT, self::ISSUED, self::PARTIALLY_PAID, self::PAID, self::OVERDUE, self::CANCELLED];
    }
}
