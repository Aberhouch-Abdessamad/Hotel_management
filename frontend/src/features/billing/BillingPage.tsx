import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, CreditCard, FileCheck2, Plus, ReceiptText, RotateCcw, Trash2 } from 'lucide-react';

import {
  invoiceAddLine, invoiceCancel, invoiceIssue, invoiceList, invoicePay, invoiceRemoveLine, invoiceShow, paymentList,
  paymentRefund, PAYMENT_METHODS, type Invoice, type Payment, type PaymentMethod,
} from '../../api/billing';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import { INVOICE_META, humanize } from '../../lib/statusMeta';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { errorText, newIdempotencyKey, useResource } from '../../lib/useResource';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, SearchBox, type Column } from '../../components/ui/DataTable';
import { StatTile, Tabs } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Drawer, KeyValue, Section } from '../../components/ui/Drawer';
import { FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';
import { ReasonModal } from '../maintenance/MaintenancePage';

export function BillingPage() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const openId = params.get('open') ? Number(params.get('open')) : null;
  const setOpen = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('open', String(id)); else next.delete('open');
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto max-w-7xl px-8 py-8">
      <PageHeader title="Billing" description="Bills, payments and refunds. Every change is recorded." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'invoices', label: 'Invoices' }, { value: 'payments', label: 'Payments & refunds' }]} />
      {tab === 'invoices' ? <Invoices initialStatus={params.get('status') ?? ''} onOpen={setOpen} /> : <Payments onOpenInvoice={setOpen} />}
      {openId && <InvoiceDrawer id={openId} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Invoices({ initialStatus, onOpen }: { initialStatus: string; onOpen: (id: number) => void }) {
  const [status, setStatus] = useState(initialStatus);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, refresh } = useResource(() => invoiceList({ page, per_page: 20, status: status || undefined, search: search || undefined }), [page, status, search]);
  useOperationsRefresh(['billing', 'frontdesk', 'services'], refresh);

  const columns = useMemo<Column<Invoice>[]>(() => [
    { key: 'number', header: 'Invoice', render: (i) => <button type="button" className="text-left" onClick={() => onOpen(i.id)}><p className="font-semibold text-ink hover:text-accent-600 dark:hover:text-accent-300">{i.number}</p><p className="text-xs text-subtle">{i.reservation?.reference ?? 'No reservation'}</p></button> },
    { key: 'guest', header: 'Guest', sortValue: (i) => i.guest?.full_name ?? '', render: (i) => i.guest?.full_name },
    { key: 'status', header: 'Status', render: (i) => <StatusBadge meta={INVOICE_META[i.status]} /> },
    { key: 'issued', header: 'Issued / due', sortValue: (i) => i.issued_at ?? '', render: (i) => i.issued_at ? <span>{formatDate(i.issued_at)}<span className="block text-xs text-subtle">due {formatDate(i.due_date)}</span></span> : <span className="text-subtle">Open folio</span> },
    { key: 'total', header: 'Total', className: 'text-right tabular-nums', headerClassName: 'text-right', sortValue: (i) => i.total_amount, render: (i) => formatMoney(i.total_amount) },
    { key: 'balance', header: 'Balance', className: 'text-right tabular-nums', headerClassName: 'text-right', sortValue: (i) => i.balance_due, render: (i) => <span className={i.balance_due > 0.009 && i.status !== 'draft' ? 'font-semibold text-danger-700 dark:text-danger-300' : ''}>{formatMoney(i.balance_due)}</span> },
  ], [onOpen]);

  return (
    <>
      {data?.totals && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="Receivables outstanding" value={formatMoney(data.totals.outstanding)} hint="Issued invoices with a balance" />
          <StatTile label="Overdue" value={formatMoney(data.totals.overdue)} tone={data.totals.overdue > 0 ? 'danger' : 'neutral'} hint="Past payment terms" />
          <StatTile label="In-house folios" value={formatMoney(data.totals.in_house)} hint="Accruing on current stays" />
        </div>
      )}
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        loading={loading && !data}
        rowKey={(i) => i.id}
        page={data}
        onPageChange={setPage}
        emptyIcon={<ReceiptText size={18} />}
        emptyTitle="No invoices match"
        toolbar={<>
          <SearchBox value={search} onChange={(v) => { setPage(1); setSearch(v); }} placeholder="Invoice, guest or reservation…" className="w-64" />
          <select className="lx-input h-10 w-48" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Status">
            <option value="">All statuses</option>
            <option value="issued,partially_paid,overdue">Open receivables</option>
            {Object.entries(INVOICE_META).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
          </select>
        </>}
      />
    </>
  );
}

function Payments({ onOpenInvoice }: { onOpenInvoice: (id: number) => void }) {
  const { user } = useAuth();
  const [type, setType] = useState('');
  const [method, setMethod] = useState('');
  const [page, setPage] = useState(1);
  const [refunding, setRefunding] = useState<Payment | null>(null);
  const { data, loading, refresh } = useResource(() => paymentList({ page, per_page: 25, type: type || undefined, method: method || undefined }), [page, type, method]);
  useOperationsRefresh(['billing'], refresh);

  const columns = useMemo<Column<Payment>[]>(() => [
    { key: 'date', header: 'Date', sortValue: (p) => p.paid_at, render: (p) => formatDate(p.paid_at, true) },
    { key: 'type', header: 'Type', render: (p) => <Badge tone={p.type === 'refund' ? 'danger' : p.type === 'deposit' ? 'info' : 'success'}>{humanize(p.type)}</Badge> },
    { key: 'ref', header: 'Booking', render: (p) => <span>{p.reservation_reference ?? '—'}{p.invoice_id && <button type="button" className="ml-2 text-xs text-accent-600 hover:underline dark:text-accent-300" onClick={() => onOpenInvoice(p.invoice_id!)}>invoice</button>}</span> },
    { key: 'method', header: 'Method', render: (p) => <span>{humanize(p.method)}{p.reference && <span className="block text-xs text-subtle">{p.reference}</span>}</span> },
    { key: 'by', header: 'Received by', render: (p) => p.received_by ?? '—' },
    { key: 'amount', header: 'Amount', className: 'text-right tabular-nums', headerClassName: 'text-right', sortValue: (p) => p.signed_amount, render: (p) => <span className={p.type === 'refund' ? 'text-danger-700 dark:text-danger-300' : 'text-ink'}>{formatMoney(p.signed_amount)}</span> },
    { key: 'act', header: '', render: (p) => p.type !== 'refund' && can(user, 'billing.refund') ? <Button size="sm" variant="ghost" onClick={() => setRefunding(p)}><RotateCcw size={12} /> Refund</Button> : null },
  ], [user, onOpenInvoice]);

  return (
    <>
      <DataTable columns={columns} rows={data?.data ?? []} loading={loading && !data} rowKey={(p) => p.id} page={data} onPageChange={setPage}
        emptyIcon={<CreditCard size={18} />} emptyTitle="No payments match"
        toolbar={<>
          <select className="lx-input h-10 w-40" value={type} onChange={(e) => { setPage(1); setType(e.target.value); }} aria-label="Type"><option value="">All types</option><option value="deposit">Deposits</option><option value="payment">Payments</option><option value="refund">Refunds</option></select>
          <select className="lx-input h-10 w-44" value={method} onChange={(e) => { setPage(1); setMethod(e.target.value); }} aria-label="Method"><option value="">All methods</option>{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
        </>}
      />
      {refunding && <RefundModal payment={refunding} onClose={() => setRefunding(null)} onDone={() => { setRefunding(null); void refresh(); }} />}
    </>
  );
}

/* ------------------------------------------------------------------------ */

function InvoiceDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data: inv, loading, refresh } = useResource(() => invoiceShow(id), [id]);
  const [modal, setModal] = useState<'pay' | 'line' | 'cancel' | null>(null);
  const [refunding, setRefunding] = useState<Payment | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const manage = can(user, 'billing.manage');
  const inHouse = inv?.reservation?.status === 'checked_in';

  const issue = async () => {
    setBusy(true);
    try { await invoiceIssue(id); toast.success('Invoice issued.'); void refresh(); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Drawer open onClose={onClose} width="max-w-3xl"
      title={inv ? <span className="flex items-center gap-2">{inv.number}<StatusBadge meta={INVOICE_META[inv.status]} /></span> : 'Invoice'}
      subtitle={inv ? `${inv.guest?.full_name} · ${inv.reservation?.reference ?? ''} ${inv.reservation ? `· ${formatDate(inv.reservation.check_in_date)} → ${formatDate(inv.reservation.check_out_date)}` : ''}` : undefined}>
      {loading || !inv ? <p className="text-sm text-subtle">Loading…</p> : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            {(manage || can(user, 'frontdesk.checkout')) && inv.status !== 'cancelled' && inv.balance_due > 0.009 && <Button size="sm" onClick={() => setModal('pay')}><CreditCard size={13} /> Record payment</Button>}
            {manage && inv.status === 'draft' && !inHouse && <Button size="sm" variant="secondary" loading={busy} onClick={() => void issue()}><FileCheck2 size={13} /> Issue</Button>}
            {manage && !['cancelled', 'paid'].includes(inv.status) && <Button size="sm" variant="secondary" onClick={() => setModal('line')}><Plus size={13} /> Charge / credit</Button>}
            {manage && inv.status !== 'cancelled' && inv.paid_amount <= 0 && !inHouse && <Button size="sm" variant="danger" onClick={() => setModal('cancel')}><Ban size={13} /> Cancel</Button>}
          </div>
          {inHouse && inv.status === 'draft' && <p className="mb-4 rounded-lg bg-info-100 px-3 py-2 text-xs text-info-700 dark:bg-info-500/15 dark:text-info-300">Open folio for an in-house guest — it is issued automatically at check-out.</p>}
          {inv.cancellation_reason && <p className="mb-4 rounded-lg bg-danger-100 px-3 py-2 text-xs text-danger-700">Cancelled: {inv.cancellation_reason}</p>}

          <Section title="Summary">
            <KeyValue items={[
              { label: 'Total', value: <span className="font-bold">{formatMoney(inv.total_amount)}</span> },
              { label: 'Paid', value: formatMoney(inv.paid_amount) },
              { label: 'Balance', value: <span className={inv.balance_due > 0.009 ? 'font-bold text-danger-700 dark:text-danger-300' : 'font-bold'}>{formatMoney(inv.balance_due)}</span> },
              { label: 'Issued', value: inv.issued_at ? formatDate(inv.issued_at) : '—' },
              { label: 'Due', value: formatDate(inv.due_date) },
              { label: 'Tax rate', value: `${inv.tax_rate}%` },
            ]} />
            {inv.notes && <p className="mt-2 text-xs text-muted">{inv.notes}</p>}
          </Section>

          <Section title={`Lines (${inv.items?.length ?? 0})`}>
            <div className="overflow-hidden rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-raised text-xs text-muted"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Description</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Amount</th><th /></tr></thead>
                <tbody>
                  {inv.items?.map((i) => (
                    <tr key={i.id} className="border-t border-line/70">
                      <td className="whitespace-nowrap px-3 py-1.5 text-xs text-muted">{formatDate(i.service_date)}</td>
                      <td className="px-3 py-1.5">{i.description} <span className="text-xs text-subtle">· {i.type}</span></td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{i.quantity}</td>
                      <td className={`px-3 py-1.5 text-right tabular-nums ${i.amount < 0 ? 'text-ok-700 dark:text-ok-300' : ''}`}>{formatMoney(i.amount)}</td>
                      <td className="px-1">{manage && inv.status === 'draft' && i.type !== 'accommodation' && <button type="button" aria-label="Remove line" className="p-1 text-subtle hover:text-danger-500" onClick={() => setRemoving(i.id)}><Trash2 size={13} /></button>}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-line bg-raised/50 text-sm">
                  <tr><td colSpan={3} className="px-3 py-1 text-right text-muted">Charges</td><td className="px-3 py-1 text-right tabular-nums">{formatMoney(inv.subtotal)}</td><td /></tr>
                  {inv.discount_amount > 0 && <tr><td colSpan={3} className="px-3 py-1 text-right text-muted">Credits</td><td className="px-3 py-1 text-right tabular-nums">− {formatMoney(inv.discount_amount)}</td><td /></tr>}
                  <tr><td colSpan={3} className="px-3 py-1 text-right text-muted">Tax {inv.tax_rate}%</td><td className="px-3 py-1 text-right tabular-nums">{formatMoney(inv.tax_amount)}</td><td /></tr>
                  <tr className="font-bold"><td colSpan={3} className="px-3 py-1.5 text-right">Total</td><td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(inv.total_amount)}</td><td /></tr>
                </tfoot>
              </table>
            </div>
          </Section>

          <Section title="Payments">
            {inv.payments?.length ? (
              <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                {inv.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span><Badge tone={p.type === 'refund' ? 'danger' : 'success'}>{humanize(p.type)}</Badge> <span className="text-muted">{formatDate(p.paid_at, true)} · {humanize(p.method)}{p.reference ? ` · ${p.reference}` : ''}{p.received_by ? ` · ${p.received_by}` : ''}</span></span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{formatMoney(p.signed_amount)}</span>
                      {p.type !== 'refund' && can(user, 'billing.refund') && <Button size="sm" variant="ghost" onClick={() => setRefunding(p)}><RotateCcw size={12} /></Button>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-subtle">No payments yet.</p>}
          </Section>

          {inv.audit && inv.audit.length > 0 && (
            <Section title="Audit trail">
              <ol className="space-y-1.5 text-xs">
                {inv.audit.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 text-muted">
                    <span><span className="font-semibold text-ink">{humanize(a.action)}</span> · {a.entity}{a.reason ? ` · ${a.reason}` : ''}{a.after && 'amount' in a.after ? ` · ${formatMoney(Number(a.after.amount))}` : ''}</span>
                    <span className="shrink-0">{a.user ?? 'System'} · {formatDate(a.created_at, true)}</span>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </>
      )}

      {modal === 'pay' && inv && <PayModal invoice={inv} onClose={() => setModal(null)} onDone={() => { setModal(null); void refresh(); }} />}
      {modal === 'line' && inv && <LineModal invoice={inv} onClose={() => setModal(null)} onDone={() => { setModal(null); void refresh(); }} />}
      {modal === 'cancel' && inv && <ReasonModal title={`Cancel ${inv.number}`} confirm="Cancel invoice" danger onClose={() => setModal(null)} onSubmit={async (r) => { await invoiceCancel(inv.id, r); setModal(null); toast.success('Invoice cancelled.'); void refresh(); }} />}
      {removing && inv && <ReasonModal title="Remove line" confirm="Remove" danger onClose={() => setRemoving(null)} onSubmit={async (r) => { await invoiceRemoveLine(inv.id, removing, r); setRemoving(null); toast.success('Line removed.'); void refresh(); }} />}
      {refunding && <RefundModal payment={refunding} onClose={() => setRefunding(null)} onDone={() => { setRefunding(null); void refresh(); }} />}
    </Drawer>
  );
}

function PayModal({ invoice, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const key = useRef(newIdempotencyKey());
  const [amount, setAmount] = useState(invoice.balance_due.toFixed(2));
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try { await invoicePay(invoice.id, { amount: Number(amount), method, reference: reference || undefined }, key.current); toast.success('Payment recorded.'); onDone(); }
    catch (e) { toast.error(errorText(e)); key.current = newIdempotencyKey(); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Payment · ${invoice.number}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!(Number(amount) > 0) || Number(amount) > invoice.balance_due + 0.001}>Record {formatMoney(Number(amount) || 0)}</Button></>}>
      <p className="mb-3 text-sm text-muted">Balance due {formatMoney(invoice.balance_due)}. Partial payments are allowed.</p>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="Amount" required><Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
        <FormField label="Method"><Select value={method} options={PAYMENT_METHODS} onChange={(e) => setMethod(e.target.value as PaymentMethod)} /></FormField>
        <FormField label="Transaction ref"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></FormField>
      </div>
    </Modal>
  );
}

function LineModal({ invoice, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ type: 'fee' as 'fee' | 'adjustment', description: '', quantity: '1', unit_price: '', reason: '' });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await invoiceAddLine(invoice.id, { type: form.type, description: form.description, quantity: Number(form.quantity), unit_price: Number(form.unit_price), reason: form.reason });
      toast.success('Line posted.');
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Charge or credit · ${invoice.number}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!form.description || !Number(form.unit_price) || form.reason.trim().length < 3}>Post line</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'fee' | 'adjustment' })} options={[{ value: 'fee', label: 'Fee / charge' }, { value: 'adjustment', label: 'Adjustment (credit if negative)' }]} /></FormField>
        <FormField label="Description" required><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></FormField>
        <FormField label="Quantity"><Input type="number" min={0.01} step="0.01" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></FormField>
        <FormField label="Unit price" required hint={form.type === 'adjustment' ? 'Negative for a credit, e.g. -50' : undefined}><Input type="number" step="0.01" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} /></FormField>
        <FormField label="Reason (audit)" required className="col-span-2"><Textarea className="min-h-14" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></FormField>
      </div>
    </Modal>
  );
}

function RefundModal({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const key = useRef(newIdempotencyKey());
  const [amount, setAmount] = useState(payment.amount.toFixed(2));
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try { await paymentRefund(payment.id, { amount: Number(amount), reason, reference: reference || undefined }, key.current); toast.success('Refund recorded.'); onDone(); }
    catch (e) { toast.error(errorText(e)); key.current = newIdempotencyKey(); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Refund payment" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={() => void submit()} loading={saving} disabled={!(Number(amount) > 0) || reason.trim().length < 3}>Refund {formatMoney(Number(amount) || 0)}</Button></>}>
      <p className="mb-3 text-sm text-muted">Original {humanize(payment.type)} of {formatMoney(payment.amount)} via {humanize(payment.method)} on {formatDate(payment.paid_at)}. Refunds cannot exceed what remains refundable on this payment.</p>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Amount" required><Input type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
        <FormField label="Refund reference"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></FormField>
        <FormField label="Reason" required className="col-span-2"><Textarea className="min-h-14" value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
      </div>
    </Modal>
  );
}
