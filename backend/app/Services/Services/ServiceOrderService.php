<?php

namespace App\Services\Services;

use App\Models\InvoiceItem;
use App\Models\Reservation;
use App\Models\Service;
use App\Models\ServiceOrder;
use App\Models\User;
use App\Services\Billing\BillingService;
use App\Services\Notifications\Notifier;
use App\Support\ActivityLogger;
use App\Support\AuditLogger;
use App\Support\Money;
use App\Support\ReservationStatus;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Additional services posted to a guest's folio. The price is frozen on
 * the order at posting time, and the order and its invoice line are
 * written in the same transaction so the folio can never miss a charge.
 */
class ServiceOrderService
{
    public function __construct(private readonly BillingService $billing)
    {
    }

    public function create(Reservation $reservation, array $data, User $user): ServiceOrder
    {
        return DB::transaction(function () use ($reservation, $data, $user) {
            $reservation = Reservation::query()->lockForUpdate()->findOrFail($reservation->id);
            if (! in_array($reservation->status, [ReservationStatus::CONFIRMED, ReservationStatus::CHECKED_IN], true)) {
                throw ValidationException::withMessages(['reservation_id' => ['Services can only be added to confirmed or in-house reservations.']]);
            }

            $service = Service::query()->where('is_active', true)->findOrFail($data['service_id']);
            $quantity = max(1, (int) ($data['quantity'] ?? 1));
            $roomId = $data['room_id'] ?? $reservation->rooms()->value('room_id');

            if ($roomId && ! $reservation->rooms()->where('room_id', $roomId)->exists()) {
                throw ValidationException::withMessages(['room_id' => ['That room is not part of this reservation.']]);
            }

            $invoice = $this->billing->openFolio($reservation, $user);
            if (! $invoice->isEditable()) {
                throw ValidationException::withMessages(['reservation_id' => ['The folio has already been issued.']]);
            }

            $order = ServiceOrder::create([
                'reservation_id' => $reservation->id,
                'service_id' => $service->id,
                'room_id' => $roomId,
                'quantity' => $quantity,
                'unit_price' => $service->price,
                'total' => Money::round((float) $service->price * $quantity),
                'status' => 'ordered',
                'notes' => $data['notes'] ?? null,
                'ordered_by' => $user->id,
            ]);

            $this->billing->addLine($invoice, [
                'type' => 'service',
                'description' => $service->name.($quantity > 1 ? " × {$quantity}" : ''),
                'quantity' => $quantity,
                'unit_price' => (float) $service->price,
                'service_order_id' => $order->id,
                'reason' => 'Service order #'.$order->id,
            ], $user);

            ActivityLogger::log('services.order_created', $user, $order, [
                'reservation' => $reservation->reference,
                'service' => $service->name,
                'total' => (float) $order->total,
            ]);
            Notifier::operations('services', 'ordered', [$order->id]);

            return $order->fresh(['service', 'room', 'reservation.guest', 'orderedBy']);
        });
    }

    public function deliver(ServiceOrder $order, User $user): ServiceOrder
    {
        if ($order->status !== 'ordered') {
            throw ValidationException::withMessages(['status' => ['Only open orders can be marked delivered.']]);
        }
        $order->forceFill(['status' => 'delivered', 'delivered_at' => now()])->save();
        ActivityLogger::log('services.order_delivered', $user, $order, ['service' => $order->service->name]);
        Notifier::operations('services', 'delivered', [$order->id]);

        return $order->fresh(['service', 'room', 'reservation.guest', 'orderedBy']);
    }

    public function cancel(ServiceOrder $order, string $reason, User $user): ServiceOrder
    {
        return DB::transaction(function () use ($order, $reason, $user) {
            $order = ServiceOrder::query()->lockForUpdate()->findOrFail($order->id);
            if ($order->status === 'cancelled') {
                return $order;
            }

            $line = InvoiceItem::query()->where('service_order_id', $order->id)->first();
            if ($line) {
                if (! $line->invoice->isEditable()) {
                    throw ValidationException::withMessages(['status' => ['The folio is already issued — post a credit adjustment in Billing instead.']]);
                }
                $this->billing->removeLine($line, 'Service order cancelled: '.$reason, $user);
            }

            $before = $order->only(['status', 'total']);
            $order->forceFill(['status' => 'cancelled', 'cancelled_at' => now(), 'notes' => trim(($order->notes ?? '').' · Cancelled: '.$reason, ' ·')])->save();
            AuditLogger::record('service_orders', $order->id, 'cancel', $before, $order->only(array_keys($before)), $reason, $user);
            Notifier::operations('services', 'cancelled', [$order->id]);

            return $order->fresh(['service', 'room', 'reservation.guest', 'orderedBy']);
        });
    }
}
