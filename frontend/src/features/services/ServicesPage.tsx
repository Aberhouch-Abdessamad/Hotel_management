import { useMemo, useState } from 'react';
import { Building2, Check, Pencil, Plus, Trash2 } from 'lucide-react';

import {
  orderCancel, orderDeliver, orderList, serviceCreate, serviceDelete, serviceList, serviceUpdate, SERVICE_CATEGORIES,
  type HotelService, type ServiceCategory, type ServiceOrder,
} from '../../api/operations';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import { humanize } from '../../lib/statusMeta';
import { errorText, useResource } from '../../lib/useResource';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Tabs } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CheckboxField, FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { ReasonModal } from '../maintenance/MaintenancePage';

export function ServicesPage() {
  const [tab, setTab] = useState<'orders' | 'catalogue'>('orders');
  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <PageHeader title="Services" description="Orders post to the guest's bill at today's price." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'orders', label: 'Orders' }, { value: 'catalogue', label: 'Catalogue' }]} />
      {tab === 'orders' ? <Orders /> : <Catalogue />}
    </div>
  );
}

function Orders() {
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState('ordered');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<ServiceOrder | null>(null);
  const { data, loading, refresh } = useResource(() => orderList({ page, per_page: 20, status: status || undefined, category: category || undefined }), [page, status, category]);
  useOperationsRefresh(['services'], refresh);
  const canOrder = can(user, 'services.order') || can(user, 'services.manage');

  const columns = useMemo<Column<ServiceOrder>[]>(() => [
    { key: 'svc', header: 'Service', render: (o) => <span><span className="font-semibold text-ink">{o.service?.name}</span><span className="block text-xs text-subtle">{humanize(o.service?.category ?? '')}{o.notes ? ` · ${o.notes}` : ''}</span></span> },
    { key: 'guest', header: 'Guest / room', render: (o) => <span>{o.guest}<span className="block text-xs text-subtle">{o.reservation_reference}{o.room_number ? ` · room ${o.room_number}` : ''}</span></span> },
    { key: 'qty', header: 'Qty', className: 'tabular-nums', render: (o) => o.quantity },
    { key: 'total', header: 'Total', className: 'text-right tabular-nums', headerClassName: 'text-right', sortValue: (o) => o.total, render: (o) => formatMoney(o.total) },
    { key: 'status', header: 'Status', render: (o) => <Badge tone={o.status === 'delivered' ? 'success' : o.status === 'cancelled' ? 'danger' : 'info'}>{humanize(o.status)}</Badge> },
    { key: 'when', header: 'Ordered', sortValue: (o) => o.created_at, render: (o) => <span className="text-xs">{formatDate(o.created_at, true)}<span className="block text-subtle">{o.ordered_by}</span></span> },
    {
      key: 'act', header: '', render: (o) => canOrder && o.status === 'ordered' ? (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="secondary" onClick={async () => { try { await orderDeliver(o.id); toast.success('Marked delivered.'); void refresh(); } catch (e) { toast.error(errorText(e)); } }}><Check size={12} /> Delivered</Button>
          <Button size="sm" variant="ghost" onClick={() => setCancelling(o)}>Cancel</Button>
        </div>
      ) : null,
    },
  ], [canOrder, toast, refresh]);

  return (
    <>
      <DataTable columns={columns} rows={data?.data ?? []} loading={loading && !data} rowKey={(o) => o.id} page={data} onPageChange={setPage}
        emptyIcon={<Building2 size={18} />} emptyTitle="No orders" emptyDescription="Post services from a reservation or the front desk."
        toolbar={<>
          <select className="lx-input h-10 w-40" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Status"><option value="">All</option><option value="ordered">Open</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select>
          <select className="lx-input h-10 w-44" value={category} onChange={(e) => { setPage(1); setCategory(e.target.value); }} aria-label="Category"><option value="">All categories</option>{SERVICE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </>}
      />
      {cancelling && <ReasonModal title="Cancel service order" confirm="Cancel order" danger onClose={() => setCancelling(null)}
        onSubmit={async (r) => { await orderCancel(cancelling.id, r); setCancelling(null); toast.success('Order cancelled and removed from the folio.'); void refresh(); }} />}
    </>
  );
}

function Catalogue() {
  const { user } = useAuth();
  const toast = useToast();
  const manage = can(user, 'services.manage');
  const { data, loading, refresh } = useResource(() => serviceList(), []);
  const [editing, setEditing] = useState<HotelService | 'new' | null>(null);
  const [archiving, setArchiving] = useState<HotelService | null>(null);

  const columns = useMemo<Column<HotelService>[]>(() => [
    { key: 'name', header: 'Service', sortValue: (s) => s.name, render: (s) => <span><span className="font-semibold text-ink">{s.name}</span>{s.description && <span className="block text-xs text-subtle">{s.description}</span>}</span> },
    { key: 'cat', header: 'Category', sortValue: (s) => s.category, render: (s) => humanize(s.category) },
    { key: 'price', header: 'Price', className: 'tabular-nums', sortValue: (s) => s.price, render: (s) => `${formatMoney(s.price)} / ${s.unit}` },
    { key: 'orders', header: 'Orders', className: 'tabular-nums', sortValue: (s) => s.orders_count ?? 0, render: (s) => s.orders_count ?? 0 },
    { key: 'active', header: 'Status', render: (s) => <Badge tone={s.is_active ? 'success' : 'neutral'}>{s.is_active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'act', header: '', render: (s) => manage ? <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEditing(s)} aria-label="Edit"><Pencil size={12} /></Button><Button size="sm" variant="ghost" onClick={() => setArchiving(s)} aria-label="Archive"><Trash2 size={12} /></Button></div> : null },
  ], [manage]);

  return (
    <>
      <DataTable columns={columns} rows={data ?? []} loading={loading && !data} rowKey={(s) => s.id} emptyTitle="No services configured"
        toolbar={manage ? <Button className="ml-auto" onClick={() => setEditing('new')}><Plus size={15} /> New service</Button> : undefined} />
      {editing && <ServiceModal target={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void refresh(); }} />}
      <ConfirmDialog open={archiving !== null} title="Archive service" danger confirmLabel="Archive" message={`${archiving?.name} will no longer be orderable. Past orders keep their price.`}
        onCancel={() => setArchiving(null)} onConfirm={async () => { if (!archiving) return; try { await serviceDelete(archiving.id); toast.success('Service archived.'); setArchiving(null); void refresh(); } catch (e) { toast.error(errorText(e)); } }} />
    </>
  );
}

function ServiceModal({ target, onClose, onDone }: { target: HotelService | 'new'; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const s = target === 'new' ? null : target;
  const [form, setForm] = useState({ name: s?.name ?? '', category: s?.category ?? 'restaurant' as ServiceCategory, description: s?.description ?? '', price: s ? String(s.price) : '', unit: s?.unit ?? 'item', is_active: s?.is_active ?? true });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      const payload = { ...form, price: Number(form.price), description: form.description || null };
      if (s) await serviceUpdate(s.id, payload); else await serviceCreate(payload);
      toast.success('Service saved.');
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={s ? `Edit ${s.name}` : 'New service'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!form.name || form.price === ''}>Save</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Name" required className="col-span-2"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></FormField>
        <FormField label="Category"><Select value={form.category} options={SERVICE_CATEGORIES} onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory })} /></FormField>
        <FormField label="Unit"><Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="item, guest, hour…" /></FormField>
        <FormField label="Price" required hint={s ? 'Changes apply to new orders only.' : undefined}><Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></FormField>
        <div className="flex items-end"><CheckboxField label="Active" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} /></div>
        <FormField label="Description" className="col-span-2"><Textarea className="min-h-14" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></FormField>
      </div>
    </Modal>
  );
}
