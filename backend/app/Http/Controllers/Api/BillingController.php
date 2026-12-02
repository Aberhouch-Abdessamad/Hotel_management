<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\InvoiceLineRequest;
use App\Http\Requests\PaymentRequest;
use App\Http\Requests\ReasonRequest;
use App\Http\Requests\RefundRequest;
use App\Http\Resources\AuditLogResource;
use App\Http\Resources\InvoiceResource;
use App\Http\Resources\PaymentResource;
use App\Models\AuditLog;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Services\Billing\BillingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class BillingController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly BillingService $billing)
    {
    }

    public function index(Request $request): JsonResource
    {
        $invoices = Invoice::query()->with(['guest', 'reservation'])
            ->when($request->filled('status'), fn ($q) => $q->whereIn('status', explode(',', (string) $request->input('status'))))
            ->when($request->boolean('outstanding'), fn ($q) => $q->where('balance_due', '>', 0)->where('status', '!=', 'cancelled'))
            ->when($request->filled('search'), function ($q) use ($request) {
                $s = $request->string('search');
                $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")
                    ->orWhereHas('guest', fn ($g) => $g->where('full_name', 'like', "%{$s}%"))
                    ->orWhereHas('reservation', fn ($r) => $r->where('reference', 'like', "%{$s}%")));
            })
            ->latest('id')
            ->paginate((int) $request->input('per_page', 20));

        return $this->paginated($invoices, InvoiceResource::class)->additional([
            'totals' => [
                'outstanding' => round((float) Invoice::query()->whereIn('status', ['issued', 'partially_paid', 'overdue'])->sum('balance_due'), 2),
                'overdue' => round((float) Invoice::query()->where('status', 'overdue')->sum('balance_due'), 2),
                'in_house' => round((float) Invoice::query()->where('status', 'draft')->sum('balance_due'), 2),
            ],
        ]);
    }

    public function show(Request $request, Invoice $invoice): JsonResponse
    {
        $invoice->load(['guest', 'reservation', 'items', 'payments.receiver']);
        $audit = $request->user()->can('audit.view') || $request->user()->can('billing.manage')
            ? AuditLog::query()->with('user')
                ->where(fn ($q) => $q->where(fn ($w) => $w->where('entity', 'invoices')->where('entity_id', (string) $invoice->id))
                    ->orWhere(fn ($w) => $w->where('entity', 'payments')->whereIn('entity_id', $invoice->payments->pluck('id')->map(fn ($id) => (string) $id))))
                ->latest('created_at')->latest('id')->limit(50)->get()
            : collect();

        return response()->json(['data' => array_merge(
            (new InvoiceResource($invoice))->resolve(),
            ['audit' => AuditLogResource::collection($audit)->resolve()],
        )]);
    }

    public function issue(Request $request, Invoice $invoice): InvoiceResource
    {
        $request->validate(['due_days' => ['nullable', 'integer', 'between:0,120']]);

        return new InvoiceResource($this->billing->issue($invoice, $request->user(), $request->input('due_days'))->load(['items', 'payments', 'guest', 'reservation']));
    }

    public function cancel(ReasonRequest $request, Invoice $invoice): InvoiceResource
    {
        return new InvoiceResource($this->billing->cancel($invoice, $request->validated('reason'), $request->user())->load(['items', 'payments', 'guest', 'reservation']));
    }

    public function addLine(InvoiceLineRequest $request, Invoice $invoice): InvoiceResource
    {
        $this->billing->addLine($invoice, $request->validated(), $request->user());

        return new InvoiceResource($invoice->fresh(['items', 'payments', 'guest', 'reservation']));
    }

    public function removeLine(ReasonRequest $request, Invoice $invoice, InvoiceItem $item): InvoiceResource
    {
        abort_unless($item->invoice_id === $invoice->id, 404);
        $this->billing->removeLine($item, $request->validated('reason'), $request->user());

        return new InvoiceResource($invoice->fresh(['items', 'payments', 'guest', 'reservation']));
    }

    public function pay(PaymentRequest $request, Invoice $invoice): JsonResponse
    {
        $payment = $this->billing->recordPayment($invoice, $request->payload('pay'), $request->user());

        return $this->created(['data' => (new PaymentResource($payment->load('receiver')))->resolve()]);
    }

    public function payments(Request $request): JsonResource
    {
        $payments = Payment::query()->with(['receiver', 'reservation'])
            ->when($request->filled('type'), fn ($q) => $q->where('type', $request->string('type')))
            ->when($request->filled('method'), fn ($q) => $q->where('method', $request->string('method')))
            ->when($request->filled('from'), fn ($q) => $q->whereDate('paid_at', '>=', $request->input('from')))
            ->when($request->filled('to'), fn ($q) => $q->whereDate('paid_at', '<=', $request->input('to')))
            ->latest('paid_at')->latest('id')
            ->paginate((int) $request->input('per_page', 25));

        return $this->paginated($payments, PaymentResource::class);
    }

    public function refund(RefundRequest $request, Payment $payment): JsonResponse
    {
        $refund = $this->billing->refund($payment, $request->payload(), $request->user());

        return $this->created(['data' => (new PaymentResource($refund->load('receiver')))->resolve()]);
    }
}
