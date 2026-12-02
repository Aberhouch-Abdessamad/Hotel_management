import { useMemo, useState } from 'react';
import { CheckCircle2, Hammer, Play, Plus, ShieldCheck, Wrench, XCircle } from 'lucide-react';

import {
  MT_CATEGORIES, mtAssign, mtCancel, mtComplete, mtCreate, mtList, mtStart, mtTechnicians, mtVerify, PRIORITIES,
  type MaintenanceRequest, type Priority,
} from '../../api/operations';
import { roomList } from '../../api/rooms';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney, formatRelative } from '../../lib/format';
import { MT_META, PRIORITY_META, humanize } from '../../lib/statusMeta';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { errorText, useResource } from '../../lib/useResource';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, SearchBox, type Column } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Drawer, KeyValue, Section } from '../../components/ui/Drawer';
import { CheckboxField, FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';

const VIEWS = [
  { value: '', label: 'Active requests' },
  { value: 'open', label: 'Open (unassigned)' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Awaiting verification' },
  { value: 'verified,cancelled', label: 'Closed' },
];

export function MaintenancePage() {
  const { user } = useAuth();
  const manage = can(user, 'maintenance.manage');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<MaintenanceRequest | null>(null);

  const { data, loading, refresh } = useResource(
    () => mtList({ page, per_page: 25, status: status || undefined, priority: priority || undefined, search: search || undefined }),
    [page, status, priority, search],
  );
  useOperationsRefresh(['maintenance'], refresh);

  const columns = useMemo<Column<MaintenanceRequest>[]>(() => [
    {
      key: 'title', header: 'Request', render: (m) => (
        <button type="button" className="text-left" onClick={() => setOpen(m)}>
          <p className="font-semibold text-ink hover:text-accent-600 dark:hover:text-accent-300">{m.title}</p>
          <p className="text-xs text-subtle">{m.reference} · {humanize(m.category)} · {formatRelative(m.created_at)}</p>
        </button>
      ),
    },
    { key: 'where', header: 'Location', render: (m) => m.room ? <span>Room <span className="font-semibold tabular-nums">{m.room.number}</span>{m.blocks_room && <span className="ml-1.5"><Badge tone="danger">Out of order</Badge></span>}</span> : <span className="text-muted">{m.location}</span> },
    { key: 'priority', header: 'Priority', sortValue: (m) => PRIORITIES.indexOf(m.priority), render: (m) => <StatusBadge meta={PRIORITY_META[m.priority]} /> },
    { key: 'status', header: 'Status', render: (m) => <StatusBadge meta={MT_META[m.status]} /> },
    { key: 'tech', header: 'Technician', render: (m) => m.assignee?.name ?? <span className="text-subtle">Unassigned</span> },
    { key: 'cost', header: 'Cost', className: 'text-right', headerClassName: 'text-right', sortValue: (m) => m.total_cost, render: (m) => (m.total_cost ? formatMoney(m.total_cost) : '—') },
  ], []);

  return (
    <div className="mx-auto max-w-7xl px-8 py-8">
      <PageHeader
        title="Maintenance"
        description="Out-of-order rooms stay off sale until the repair is verified."
        actions={(can(user, 'maintenance.request') || manage) ? <Button onClick={() => setCreating(true)}><Plus size={15} /> Report issue</Button> : undefined}
      />
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        loading={loading && !data}
        rowKey={(m) => m.id}
        page={data}
        onPageChange={setPage}
        emptyIcon={<Wrench size={18} />}
        emptyTitle="No requests in this view"
        toolbar={<>
          <SearchBox value={search} onChange={(v) => { setPage(1); setSearch(v); }} placeholder="Title or reference…" className="w-60" />
          <select className="lx-input h-10 w-52" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="View">{VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select>
          <select className="lx-input h-10 w-36" value={priority} onChange={(e) => { setPage(1); setPriority(e.target.value); }} aria-label="Priority">
            <option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p} value={p}>{humanize(p)}</option>)}
          </select>
        </>}
      />
      {creating && <CreateRequestModal onClose={() => setCreating(false)} onDone={() => { setCreating(false); void refresh(); }} />}
      {open && <RequestDrawer request={open} onClose={() => setOpen(null)} onChanged={(m) => { setOpen(m); void refresh(); }} />}
    </div>
  );
}

function RequestDrawer({ request: m, onClose, onChanged }: { request: MaintenanceRequest; onClose: () => void; onChanged: (m: MaintenanceRequest) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const manage = can(user, 'maintenance.manage');
  const techs = useResource(() => (manage ? mtTechnicians() : Promise.resolve([])), [manage]);
  const [modal, setModal] = useState<'complete' | 'reject' | 'cancel' | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = m.assignee?.id === user?.id;
  const canWork = manage || (can(user, 'maintenance.execute') && (mine || (m.status === 'open' && !m.assignee)));

  const run = async (fn: () => Promise<MaintenanceRequest>, msg: string) => {
    setBusy(true);
    try { onChanged(await fn()); toast.success(msg); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <Drawer open onClose={onClose} title={<span className="flex items-center gap-2">{m.title}<StatusBadge meta={MT_META[m.status]} /></span>} subtitle={`${m.reference} · reported by ${m.reporter ?? '—'} ${formatRelative(m.created_at)}`}>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {manage && ['open', 'assigned'].includes(m.status) && (
          <select className="lx-input h-8 w-52 py-0 text-xs" value="" disabled={busy} onChange={(e) => e.target.value && void run(() => mtAssign(m.id, Number(e.target.value)), 'Technician assigned.')}>
            <option value="">{m.assignee ? `Reassign (${m.assignee.name})…` : 'Assign technician…'}</option>
            {techs.data?.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.open_tasks} open</option>)}
          </select>
        )}
        {canWork && ['open', 'assigned'].includes(m.status) && <Button size="sm" loading={busy} onClick={() => void run(() => mtStart(m.id), 'Work started.')}><Play size={12} /> Start work</Button>}
        {canWork && m.status === 'in_progress' && <Button size="sm" onClick={() => setModal('complete')}><Hammer size={12} /> Complete</Button>}
        {manage && m.status === 'completed' && <>
          <Button size="sm" variant="accent" loading={busy} onClick={() => void run(() => mtVerify(m.id, true), m.blocks_room ? 'Verified — room sent to housekeeping before sale.' : 'Repair verified.')}><ShieldCheck size={12} /> Verify repair</Button>
          <Button size="sm" variant="secondary" onClick={() => setModal('reject')}><XCircle size={12} /> Reject</Button>
        </>}
        {manage && ['open', 'assigned', 'in_progress'].includes(m.status) && <Button size="sm" variant="ghost" onClick={() => setModal('cancel')}>Cancel request</Button>}
      </div>

      <Section title="Details">
        <KeyValue items={[
          { label: 'Location', value: m.room ? `Room ${m.room.number} (floor ${m.room.floor})` : m.location },
          { label: 'Category', value: humanize(m.category) },
          { label: 'Priority', value: <StatusBadge meta={PRIORITY_META[m.priority]} /> },
          { label: 'Blocks room', value: m.blocks_room ? 'Yes — out of order' : 'No' },
          { label: 'Technician', value: m.assignee?.name ?? '—' },
          { label: 'Verified by', value: m.verifier ?? '—' },
        ]} />
        {m.description && <p className="mt-3 whitespace-pre-line text-sm text-ink">{m.description}</p>}
      </Section>
      <Section title="Timeline">
        <ul className="space-y-1 text-sm text-muted">
          <li>Reported · {formatDate(m.created_at, true)}</li>
          {m.assigned_at && <li>Assigned · {formatDate(m.assigned_at, true)}</li>}
          {m.started_at && <li>Started · {formatDate(m.started_at, true)}</li>}
          {m.completed_at && <li>Completed · {formatDate(m.completed_at, true)}</li>}
          {m.verified_at && <li className="flex items-center gap-1 text-ok-700 dark:text-ok-300"><CheckCircle2 size={13} /> Verified · {formatDate(m.verified_at, true)}</li>}
        </ul>
      </Section>
      {(m.resolution_notes || m.total_cost > 0) && (
        <Section title="Resolution & cost">
          {m.resolution_notes && <p className="whitespace-pre-line text-sm text-ink">{m.resolution_notes}</p>}
          <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
            <div><dt className="text-xs text-subtle">Parts</dt><dd className="tabular-nums">{formatMoney(m.parts_cost)}</dd></div>
            <div><dt className="text-xs text-subtle">Labour</dt><dd className="tabular-nums">{formatMoney(m.labor_cost)}</dd></div>
            <div><dt className="text-xs text-subtle">Total</dt><dd className="font-semibold tabular-nums">{formatMoney(m.total_cost)}</dd></div>
          </dl>
        </Section>
      )}

      {modal === 'complete' && <CompleteModal request={m} onClose={() => setModal(null)} onDone={(x) => { setModal(null); onChanged(x); }} />}
      {(modal === 'reject' || modal === 'cancel') && (
        <ReasonModal title={modal === 'reject' ? 'Reject repair' : 'Cancel request'} onClose={() => setModal(null)}
          onSubmit={async (reason) => { const x = modal === 'reject' ? await mtVerify(m.id, false, reason) : await mtCancel(m.id, reason); setModal(null); onChanged(x); toast.success(modal === 'reject' ? 'Sent back to the technician.' : 'Request cancelled.'); }} />
      )}
    </Drawer>
  );
}

function CompleteModal({ request, onClose, onDone }: { request: MaintenanceRequest; onClose: () => void; onDone: (m: MaintenanceRequest) => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ resolution_notes: '', parts_cost: '', labor_cost: '' });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      onDone(await mtComplete(request.id, { resolution_notes: form.resolution_notes, parts_cost: Number(form.parts_cost) || 0, labor_cost: Number(form.labor_cost) || 0 }));
      toast.success('Marked complete — awaiting verification.');
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Complete ${request.reference}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={form.resolution_notes.trim().length < 3}>Submit for verification</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="What was done?" required className="col-span-2"><Textarea value={form.resolution_notes} onChange={(e) => setForm({ ...form, resolution_notes: e.target.value })} /></FormField>
        <FormField label="Parts cost"><Input type="number" min={0} step="0.01" value={form.parts_cost} onChange={(e) => setForm({ ...form, parts_cost: e.target.value })} /></FormField>
        <FormField label="Labour cost"><Input type="number" min={0} step="0.01" value={form.labor_cost} onChange={(e) => setForm({ ...form, labor_cost: e.target.value })} /></FormField>
      </div>
    </Modal>
  );
}

export function ReasonModal({ title, onClose, onSubmit, confirm = 'Confirm', danger }: { title: string; onClose: () => void; onSubmit: (reason: string) => Promise<void>; confirm?: string; danger?: boolean }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>Back</Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={saving} disabled={reason.trim().length < 3} onClick={async () => { setSaving(true); try { await onSubmit(reason); } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); } }}>{confirm}</Button></>}>
      <FormField label="Reason" required hint="Recorded in the audit trail."><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
    </Modal>
  );
}

function CreateRequestModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const rooms = useResource(() => roomList({ per_page: 200, active_only: true }).then((r) => r.data), []);
  const [form, setForm] = useState({ room_id: '', location: '', title: '', description: '', category: 'general', priority: 'normal' as Priority, blocks_room: false });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      const r = await mtCreate({ ...form, room_id: form.room_id ? Number(form.room_id) : undefined, location: form.location || undefined });
      toast.success(`${r.reference} logged${r.blocks_room ? ' — room taken out of order' : ''}.`);
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Report maintenance issue" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={form.title.trim().length < 3 || (!form.room_id && !form.location.trim())}>Log request</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Room">
          <select className="lx-input" value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value, blocks_room: e.target.value ? form.blocks_room : false })}>
            <option value="">Public area / other</option>
            {rooms.data?.map((r) => <option key={r.id} value={r.id}>Room {r.number}</option>)}
          </select>
        </FormField>
        <FormField label="Location" hint={form.room_id ? 'Optional' : 'Required for non-room areas'}><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></FormField>
        <FormField label="Title" required className="col-span-2"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></FormField>
        <FormField label="Category"><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={MT_CATEGORIES.map((c) => ({ value: c, label: humanize(c) }))} /></FormField>
        <FormField label="Priority"><Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })} options={PRIORITIES.map((p) => ({ value: p, label: humanize(p) }))} /></FormField>
        <FormField label="Description" className="col-span-2"><Textarea className="min-h-16" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></FormField>
        {form.room_id && <div className="col-span-2"><CheckboxField label="Take the room out of order (blocks new reservations)" checked={form.blocks_room} onChange={(v) => setForm({ ...form, blocks_room: v })} /></div>}
      </div>
    </Modal>
  );
}
