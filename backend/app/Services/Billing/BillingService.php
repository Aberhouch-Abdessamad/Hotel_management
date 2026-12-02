<?php

namespace App\Services\Billing;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\User;
use App\Services\Notifications\Notifier;
use App\Support\ActivityLogger;
use App\Support\AuditLogger;
use App\Support\HotelSettings;
use App\Support\InvoiceStatus as Status;
use App\Support\Money;
use App\Support\ReservationStatus;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Folio & receivables.
 *
 * - One invoice (folio) per reservation, opened as Draft when the stay
 *   starts or when the first charge is posted.
 * - Draft lines are re-derivable (accommodation from the frozen nightly
 *   rates); once Issued, the invoice is immutable except for explicit,
 *   audited adjustments, payments and refunds.
 * - Every money mutation writes an AuditLogger before/after snapshot.
 */
class BillingService
{
    /* ------------------------------------------------------------------ */
    /*  Folio lifecycle                                                     */
    /* ------------------------------------------------------------------ */

    public function openFolio(Reservation $reservation, ?User $user = null): Invoice
    {
        return DB::transaction(function () use ($reservation, $user) {
            $invoice = Invoice::query()->where('reservation_id', $reservation->id)->lockForUpdate()->first();

            if (! $invoice) {
                $invoice = Invoice::create([
                    'number' => 'TMP-'.uniqid(),
                    'reservation_id' => $reservation->id,
                    'guest_id' => $reservation->guest_id,
                    'status' => Status::DRAFT,
                    'tax_rate' => $reservation->tax_rate,
                    'created_by' => $user?->id,
                ]);
                $invoice->forceFill(['number' => sprintf('INV-%s-%06d', now()->format('Y'), $invoice->id)])->save();
                AuditLogger::record('invoices', $invoice->id, 'create', null, $invoice->toArray(), 'Folio opened for '.$reservation->reference, $user);
                $this->syncAccommodation($invoice, $reservation);
            }

            // Deposits taken before the folio existed now settle against it.
            Payment::query()
                ->where('reservation_id', $reservation->id)
                ->whereNull('invoice_id')
                ->update(['invoice_id' => $invoice->id]);

            return $this->recalculate($invoice);
        });
    }

    /** Re-derive accommodation + booking discount on a Draft folio. */
    public function syncDraftFolio(Reservation $reservation): void
    {
        $invoice = Invoice::query()->where('reservation_id', $reservation->id)->first();
        if ($invoice && $invoice->isEditable()) {
            $this->syncAccommodation($invoice, $reservation->fresh());
            $this->recalculate($invoice);
        }
    }

    private function syncAccommodation(Invoice $invoice, Reservation $reservation): void
    {
        $invoice->items()->where(function ($q) {
            $q->where('type', 'accommodation')
                ->orWhere(fn ($w) => $w->where('type', 'adjustment')->where('description', 'like', 'Booking discount%'));
        })->delete();

        foreach ($reservation->rooms()->with(['room', 'roomType'])->get() as $line) {
            foreach ($line->nightly_rates as $night) {
                $invoice->items()->create([
                    'type' => 'accommodation',
                    'description' => sprintf('Room %s · %s', $line->room->number, $line->roomType->name),
                    'service_date' => $night['date'],
                    'quantity' => 1,
                    'unit_price' => $night['rate'],
                    'amount' => $night['rate'],
                    'reservation_room_id' => $line->id,
                ]);
            }
        }

        if ((float) $reservation->discount_amount > 0) {
            $accommodation = (float) $invoice->items()->where('type', 'accommodation')->sum('amount');
            // Pro-rate when the stay was shortened after booking.
            $discount = (float) $reservation->subtotal > 0
                ? Money::round((float) $reservation->discount_amount * min(1, $accommodation / (float) $reservation->subtotal))
                : 0;
            if ($discount > 0) {
                $label = $reservation->discount?->code
                    ? 'Booking discount ('.$reservation->discount->code.')'
                    : 'Booking discount ('.($reservation->discount_type === 'percent' ? rtrim(rtrim((string) $reservation->discount_value, '0'), '.').'%' : 'fixed').')';
                $invoice->items()->create([
                    'type' => 'adjustment',
                    'description' => $label,
                    'service_date' => $reservation->check_in_date,
                    'quantity' => 1,
                    'unit_price' => -$discount,
                    'amount' => -$discount,
                ]);
            }
        }
    }

    /** Recompute totals and the derived status from lines + payments. */
    public function recalculate(Invoice $invoice): Invoice
    {
        $items = $invoice->items()->get();
        $charges = Money::round($items->where('amount', '>', 0)->sum('amount'));
        $credits = Money::round(abs($items->where('amount', '<', 0)->sum('amount')));
        $taxable = max(0, Money::round($charges - $credits));
        $tax = Money::percentOf($taxable, (float) $invoice->tax_rate);
        $total = Money::round($taxable + $tax);
        $paid = Money::round($invoice->payments()->get()->sum(fn (Payment $p) => $p->signedAmount()));
        $balance = Money::round($total - $paid);

        $status = $invoice->status;
        if (! in_array($status, [Status::DRAFT, Status::CANCELLED], true)) {
            $status = match (true) {
                $balance <= 0 && $total > 0 => Status::PAID,
                $paid > 0 => ($invoice->due_date && $invoice->due_date->lt(today()) ? Status::OVERDUE : Status::PARTIALLY_PAID),
                $invoice->due_date && $invoice->due_date->lt(today()) => Status::OVERDUE,
                default => Status::ISSUED,
            };
        }

        $invoice->forceFill([
            'subtotal' => $charges,
            'discount_amount' => $credits,
            'tax_amount' => $tax,
            'total_amount' => $total,
            'paid_amount' => $paid,
            'balance_due' => $balance,
            'status' => $status,
        ])->save();

        return $invoice;
    }

    public function issue(Invoice $invoice, ?User $user, ?int $dueDays = null): Invoice
    {
        return DB::transaction(function () use ($invoice, $user, $dueDays) {
            $invoice = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
            if ($invoice->status !== Status::DRAFT) {
                throw ValidationException::withMessages(['invoice' => ['Only draft invoices can be issued.']]);
            }
            if (! $invoice->items()->exists()) {
                throw ValidationException::withMessages(['invoice' => ['An invoice needs at least one line before it can be issued.']]);
            }

            $before = $invoice->toArray();
            $invoice->forceFill([
                'status' => Status::ISSUED,
                'issued_at' => now(),
                'due_date' => today()->addDays($dueDays ?? (int) HotelSettings::get('invoice_due_days')),
            ])->save();
            $invoice = $this->recalculate($invoice);

            AuditLogger::record('invoices', $invoice->id, 'issue', $before, $invoice->toArray(), null, $user);
            ActivityLogger::log('billing.invoice_issued', $user, $invoice, ['number' => $invoice->number, 'total' => (float) $invoice->total_amount]);

            return $invoice;
        });
    }

    public function cancel(Invoice $invoice, string $reason, ?User $user): Invoice
    {
        return DB::transaction(function () use ($invoice, $reason, $user) {
            $invoice = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
            if ($invoice->status === Status::CANCELLED) {
                return $invoice;
            }
            if ((float) $invoice->paid_amount > 0) {
                throw ValidationException::withMessages(['invoice' => ['This invoice has payments applied. Refund them before cancelling.']]);
            }
            if ($invoice->reservation && $invoice->reservation->status === ReservationStatus::CHECKED_IN) {
                throw ValidationException::withMessages(['invoice' => ['The guest is in-house; the open folio cannot be cancelled.']]);
            }

            $before = $invoice->toArray();
            $invoice->forceFill(['status' => Status::CANCELLED, 'cancelled_at' => now(), 'cancellation_reason' => $reason])->save();
            AuditLogger::record('invoices', $invoice->id, 'cancel', $before, $invoice->toArray(), $reason, $user);

            return $invoice;
        });
    }

    /** Used when a booking is cancelled / no-show before any charges were billed. */
    public function cancelDraftFolio(Reservation $reservation, string $reason, ?User $user): void
    {
        $invoice = Invoice::query()->where('reservation_id', $reservation->id)->first();
        if ($invoice && $invoice->isEditable() && (float) $invoice->paid_amount <= 0) {
            $this->cancel($invoice, $reason, $user);
        }
    }

    /* ------------------------------------------------------------------ */
    /*  Lines                                                               */
    /* ------------------------------------------------------------------ */

    public function addLine(Invoice $invoice, array $data, ?User $user): InvoiceItem
    {
        return DB::transaction(function () use ($invoice, $data, $user) {
            $invoice = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
            if (in_array($invoice->status, [Status::CANCELLED, Status::PAID], true) && (float) $data['unit_price'] > 0) {
                throw ValidationException::withMessages(['invoice' => ['Charges cannot be added to a '.str_replace('_', ' ', $invoice->status).' invoice.']]);
            }
            if ($invoice->status === Status::CANCELLED) {
                throw ValidationException::withMessages(['invoice' => ['Cancelled invoices are closed.']]);
            }

            $qty = (float) ($data['quantity'] ?? 1);
            $item = $invoice->items()->create([
                'type' => $data['type'],
                'description' => $data['description'],
                'service_date' => $data['service_date'] ?? today(),
                'quantity' => $qty,
                'unit_price' => Money::round($data['unit_price']),
                'amount' => Money::round($qty * (float) $data['unit_price']),
                'service_order_id' => $data['service_order_id'] ?? null,
                'created_by' => $user?->id,
            ]);

            $before = $invoice->only(['subtotal', 'discount_amount', 'tax_amount', 'total_amount', 'balance_due', 'status']);
            $invoice = $this->recalculate($invoice);
            AuditLogger::record('invoice_items', $item->id, 'create', null, $item->toArray(), $data['reason'] ?? null, $user);
            AuditLogger::record('invoices', $invoice->id, 'line_added', $before, $invoice->only(array_keys($before)), $data['description'], $user);

            return $item;
        });
    }

    public function removeLine(InvoiceItem $item, string $reason, ?User $user): Invoice
    {
        return DB::transaction(function () use ($item, $reason, $user) {
            $invoice = Invoice::query()->lockForUpdate()->findOrFail($item->invoice_id);
            if (! $invoice->isEditable()) {
                throw ValidationException::withMessages(['invoice' => ['Lines can only be removed from draft invoices — post a credit adjustment instead.']]);
            }
            if ($item->type === 'accommodation') {
                throw ValidationException::withMessages(['invoice' => ['Accommodation lines follow the reservation — modify the stay instead.']]);
            }

            AuditLogger::record('invoice_items', $item->id, 'delete', $item->toArray(), null, $reason, $user);
            $item->delete();

            return $this->recalculate($invoice);
        });
    }

    /* ------------------------------------------------------------------ */
    /*  Money in / out                                                      */
    /* ------------------------------------------------------------------ */

    /** Pre-arrival deposit against a reservation (folio may not exist yet). */
    public function recordDeposit(Reservation $reservation, array $data, ?User $user): Payment
    {
        return DB::transaction(function () use ($reservation, $data, $user) {
            if ($existing = $this->replay($data)) {
                return $existing;
            }

            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            if (in_array($reservation->status, [ReservationStatus::CANCELLED, ReservationStatus::NO_SHOW, ReservationStatus::CHECKED_OUT], true)) {
                throw ValidationException::withMessages(['amount' => ['Deposits cannot be taken on a closed reservation.']]);
            }

            $amount = Money::round($data['amount']);
            $outstanding = Money::round((float) $reservation->total_amount - $reservation->netPaid());
            $this->assertAmount($amount, $outstanding);

            $invoice = Invoice::query()->where('reservation_id', $reservation->id)->where('status', '!=', Status::CANCELLED)->first();

            $payment = Payment::create([
                'reservation_id' => $reservation->id,
                'invoice_id' => $invoice?->id,
                'type' => 'deposit',
                'method' => $data['method'],
                'amount' => $amount,
                'reference' => $data['reference'] ?? null,
                'idempotency_key' => $data['idempotency_key'] ?? null,
                'notes' => $data['notes'] ?? null,
                'received_by' => $user?->id,
                'paid_at' => $data['paid_at'] ?? now(),
            ]);

            if ($invoice) {
                $this->recalculate($invoice);
            }

            AuditLogger::record('payments', $payment->id, 'create', null, $payment->toArray(), 'Deposit for '.$reservation->reference, $user);
            ActivityLogger::log('billing.deposit_recorded', $user, $payment, ['reservation' => $reservation->reference, 'amount' => $amount]);
            Notifier::operations('billing', 'payment', [$payment->id]);

            return $payment;
        });
    }

    public function recordPayment(Invoice $invoice, array $data, ?User $user): Payment
    {
        return DB::transaction(function () use ($invoice, $data, $user) {
            if ($existing = $this->replay($data)) {
                return $existing;
            }

            $invoice = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
            if ($invoice->status === Status::CANCELLED) {
                throw ValidationException::withMessages(['amount' => ['Payments cannot be applied to a cancelled invoice.']]);
            }
            $this->recalculate($invoice);

            $amount = Money::round($data['amount']);
            $this->assertAmount($amount, (float) $invoice->balance_due);

            $before = $invoice->only(['paid_amount', 'balance_due', 'status']);
            $payment = Payment::create([
                'reservation_id' => $invoice->reservation_id,
                'invoice_id' => $invoice->id,
                'type' => 'payment',
                'method' => $data['method'],
                'amount' => $amount,
                'reference' => $data['reference'] ?? null,
                'idempotency_key' => $data['idempotency_key'] ?? null,
                'notes' => $data['notes'] ?? null,
                'received_by' => $user?->id,
                'paid_at' => $data['paid_at'] ?? now(),
            ]);

            $invoice = $this->recalculate($invoice);
            AuditLogger::record('payments', $payment->id, 'create', null, $payment->toArray(), 'Payment on '.$invoice->number, $user);
            AuditLogger::record('invoices', $invoice->id, 'payment_applied', $before, $invoice->only(array_keys($before)), null, $user);
            ActivityLogger::log('billing.payment_recorded', $user, $payment, ['invoice' => $invoice->number, 'amount' => $amount, 'method' => $payment->method]);
            Notifier::operations('billing', 'payment', [$payment->id]);

            return $payment;
        });
    }

    public function refund(Payment $original, array $data, ?User $user): Payment
    {
        return DB::transaction(function () use ($original, $data, $user) {
            if ($existing = $this->replay($data)) {
                return $existing;
            }

            $original = Payment::query()->lockForUpdate()->findOrFail($original->id);
            if ($original->type === 'refund') {
                throw ValidationException::withMessages(['amount' => ['A refund cannot itself be refunded.']]);
            }

            $alreadyRefunded = (float) Payment::query()->where('refunds_payment_id', $original->id)->sum('amount');
            $refundable = Money::round((float) $original->amount - $alreadyRefunded);
            $amount = Money::round($data['amount']);
            if ($amount <= 0 || $amount > $refundable + 0.001) {
                throw ValidationException::withMessages(['amount' => [sprintf('Refund must be between 0.01 and %.2f (remaining refundable on this payment).', $refundable)]]);
            }

            $refund = Payment::create([
                'reservation_id' => $original->reservation_id,
                'invoice_id' => $original->invoice_id,
                'type' => 'refund',
                'method' => $data['method'] ?? $original->method,
                'amount' => $amount,
                'reference' => $data['reference'] ?? null,
                'idempotency_key' => $data['idempotency_key'] ?? null,
                'refunds_payment_id' => $original->id,
                'notes' => $data['reason'],
                'received_by' => $user?->id,
                'paid_at' => now(),
            ]);

            if ($original->invoice_id) {
                $this->recalculate(Invoice::query()->lockForUpdate()->findOrFail($original->invoice_id));
            }

            AuditLogger::record('payments', $refund->id, 'refund', $original->toArray(), $refund->toArray(), $data['reason'], $user);
            ActivityLogger::log('billing.refund_recorded', $user, $refund, ['amount' => $amount, 'original_payment' => $original->id]);
            Notifier::toPermission('billing.manage', 'billing.refund', 'Refund issued', sprintf('%.2f refunded (payment #%d) · %s', $amount, $original->id, $data['reason']), 'warning', ['payment_id' => $refund->id], '/billing', $user?->id);

            return $refund;
        });
    }

    /** Scheduler: flag issued invoices past their due date. */
    public function markOverdue(): int
    {
        $count = 0;
        Invoice::query()
            ->whereIn('status', [Status::ISSUED, Status::PARTIALLY_PAID])
            ->whereDate('due_date', '<', today())
            ->where('balance_due', '>', 0)
            ->each(function (Invoice $invoice) use (&$count) {
                $before = $invoice->only(['status']);
                $invoice->forceFill(['status' => Status::OVERDUE])->save();
                AuditLogger::record('invoices', $invoice->id, 'overdue', $before, ['status' => Status::OVERDUE], 'Past due date '.$invoice->due_date->toDateString());
                $count++;
            });

        if ($count) {
            Notifier::toPermission('billing.manage', 'billing.overdue', "{$count} invoice(s) became overdue", 'Review outstanding balances in Billing.', 'warning', [], '/billing?status=overdue');
        }

        return $count;
    }

    private function assertAmount(float $amount, float $max): void
    {
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => ['Amount must be greater than zero.']]);
        }
        if ($amount > Money::round($max) + 0.001) {
            throw ValidationException::withMessages(['amount' => [sprintf('Amount exceeds the outstanding balance of %.2f.', max(0, $max))]]);
        }
    }

    /** Duplicate-submission guard backed by the unique idempotency_key column. */
    private function replay(array $data): ?Payment
    {
        return ! empty($data['idempotency_key'])
            ? Payment::query()->where('idempotency_key', $data['idempotency_key'])->first()
            : null;
    }
}
