import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Play, Plus, Sparkles, Wrench, XCircle } from 'lucide-react';

import {
  hkAssign, hkComplete, hkCreate, hkInspect, hkReportIssue, hkStaff, hkStart, hkTasks, MT_CATEGORIES, PRIORITIES,
  type HkStatus, type HousekeepingTask, type Priority,
} from '../../api/operations';
import { roomList } from '../../api/rooms';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { todayIso } from '../../lib/format';
import { ROOM_STATUS_META } from '../../lib/roomStatus';
import type { RoomStatusValue } from '../../api/rooms';
import { PRIORITY_META, humanize } from '../../lib/statusMeta';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { errorText, useResource } from '../../lib/useResource';
import { PageHeader, Skeleton } from '../../components/ui/Structure';
import { ErrorState } from '../../components/ui/Stat';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CheckboxField, FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';

const COLUMNS: { status: HkStatus; title: string; hint: string }[] = [
  { status: 'pending', title: 'To assign', hint: 'Waiting for a housekeeper' },
  { status: 'assigned', title: 'Assigned', hint: 'Queued for a housekeeper' },
  { status: 'in_progress', title: 'Cleaning', hint: 'Room status: Cleaning' },
  { status: 'completed', title: 'Inspection', hint: 'Room stays off sale until approved' },
  { status: 'inspected', title: 'Ready today', hint: 'Back to Available' },
];

export function HousekeepingPage() {
  const { user } = useAuth();
  const toast = useToast();
  const manage = can(user, 'housekeeping.manage');
  const [mine, setMine] = useState(!can(user, 'housekeeping.view'));
  const [assignee, setAssignee] = useState('');

  const { data, loading, error, refresh, reload } = useResource(
    () => hkTasks({ per_page: 200, mine: mine || undefined, assigned_to: assignee || undefined }).then((r) => r.data),
    [mine, assignee],
  );
  const staff = useResource(() => (manage ? hkStaff() : Promise.resolve([])), [manage]);
  useOperationsRefresh(['housekeeping', 'frontdesk', 'maintenance'], () => { void refresh(); void staff.refresh(); });

  const [creating, setCreating] = useState(false);
  const [completing, setCompleting] = useState<HousekeepingTask | null>(null);
  const [inspecting, setInspecting] = useState<HousekeepingTask | null>(null);
  const [reporting, setReporting] = useState<HousekeepingTask | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const run = async (task: HousekeepingTask, fn: () => Promise<unknown>, msg: string) => {
    setBusy(task.id);
    try { await fn(); toast.success(msg); void refresh(); void staff.refresh(); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(null); }
  };

  return (
    <div className="px-8 py-8">
      <PageHeader
        title="Housekeeping"
        description="Rooms go back on sale only after cleaning and inspection."
        actions={manage ? <Button onClick={() => setCreating(true)}><Plus size={15} /> New task</Button> : undefined}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {can(user, 'housekeeping.view') && <CheckboxField label="Only my tasks" checked={mine} onChange={setMine} />}
        {manage && (
          <select className="lx-input h-10 w-48" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Housekeeper">
            <option value="">All housekeepers</option>
            {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        {manage && staff.data && (
          <div className="ml-auto flex flex-wrap gap-1.5 text-xs">
            {staff.data.map((s) => <span key={s.id} className="rounded-full border border-line px-2.5 py-1 text-muted">{s.name} · <span className="font-semibold text-ink">{s.open_tasks}</span> open</span>)}
          </div>
        )}
      </div>

      {error && !data ? <ErrorState message={error} onRetry={() => void reload()} /> : loading && !data ? (
        <div className="grid gap-3 md:grid-cols-5">{COLUMNS.map((c) => <Skeleton key={c.status} className="h-96" />)}</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-5">
          {COLUMNS.map((col) => {
            const tasks = (data ?? []).filter((t) => t.status === col.status && (col.status !== 'inspected' || (t.inspected_at ?? '').startsWith(todayIso())));
            return (
              <section key={col.status} className="flex min-h-[200px] flex-col rounded-xl bg-raised/70 p-2.5">
                <header className="mb-2 px-1">
                  <p className="flex items-center justify-between text-sm font-semibold text-ink">{col.title}<span className="text-xs font-normal text-muted">{tasks.length}</span></p>
                  <p className="text-[11px] text-subtle">{col.hint}</p>
                </header>
                <div className="space-y-2">
                  {tasks.length === 0 && <p className="px-1 py-6 text-center text-xs text-subtle">Nothing here</p>}
                  {tasks.map((t) => {
                    const room = ROOM_STATUS_META[t.room.status as RoomStatusValue];
                    const mineTask = t.assignee?.id === user?.id;
                    const canWork = manage || mineTask || (t.status === 'pending' && can(user, 'housekeeping.execute'));
                    return (
                      <article key={t.id} className={`rounded-lg border bg-surface p-3 ${t.priority === 'urgent' ? 'border-danger-300 dark:border-danger-500/50' : 'border-line'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xl font-semibold leading-none text-ink tabular-nums">{t.room.number}</p>
                            <p className="mt-0.5 text-[11px] text-subtle">{t.room.room_type} · F{t.room.floor}</p>
                          </div>
                          <StatusBadge meta={PRIORITY_META[t.priority]} />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-ink">{humanize(t.type)}{t.requires_inspection ? '' : ' · no inspection'}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted"><span className={`h-1.5 w-1.5 rounded-full ${room?.dot}`} />Room: {room?.label}</p>
                        {t.assignee && <p className="mt-0.5 text-xs text-muted">{t.assignee.name}</p>}
                        {t.inspection_failures > 0 && <p className="mt-1"><Badge tone="danger">Re-clean ×{t.inspection_failures}</Badge></p>}
                        {t.notes && <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-[11px] text-subtle">{t.notes}</p>}

                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {manage && ['pending', 'assigned'].includes(t.status) && (
                            <select className="lx-input h-8 w-full py-0 text-xs" value={t.assignee?.id ?? ''} disabled={busy === t.id}
                              onChange={(e) => e.target.value && void run(t, () => hkAssign(t.id, Number(e.target.value)), `Room ${t.room.number} assigned.`)}>
                              <option value="">{t.assignee ? 'Reassign…' : 'Assign to…'}</option>
                              {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.open_tasks})</option>)}
                            </select>
                          )}
                          {canWork && ['pending', 'assigned'].includes(t.status) && (
                            <Button size="sm" loading={busy === t.id} onClick={() => void run(t, () => hkStart(t.id), `Cleaning room ${t.room.number}.`)}><Play size={12} /> Start</Button>
                          )}
                          {canWork && t.status === 'in_progress' && (
                            <Button size="sm" onClick={() => setCompleting(t)}><CheckCircle2 size={12} /> Done</Button>
                          )}
                          {manage && t.status === 'completed' && (
                            <Button size="sm" variant="accent" onClick={() => setInspecting(t)}><ClipboardCheck size={12} /> Inspect</Button>
                          )}
                          {canWork && ['assigned', 'in_progress'].includes(t.status) && (
                            <Button size="sm" variant="ghost" onClick={() => setReporting(t)} title="Report a maintenance issue"><Wrench size={12} /></Button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {creating && <NewTaskModal staff={staff.data ?? []} onClose={() => setCreating(false)} onDone={() => { setCreating(false); void refresh(); }} />}
      {completing && <NotesModal title={`Finish room ${completing.room.number}`} label="Notes for the supervisor (optional)" confirm="Mark cleaned" onClose={() => setCompleting(null)}
        onSubmit={async (notes) => { await hkComplete(completing.id, notes || undefined); toast.success(completing.requires_inspection ? 'Sent for inspection.' : 'Room is Available.'); setCompleting(null); void refresh(); }} />}
      {inspecting && <InspectModal task={inspecting} onClose={() => setInspecting(null)} onDone={() => { setInspecting(null); void refresh(); }} />}
      {reporting && <ReportIssueModal task={reporting} onClose={() => setReporting(null)} onDone={() => { setReporting(null); void refresh(); }} />}
    </div>
  );
}

function NotesModal({ title, label, confirm, required, onClose, onSubmit }: { title: string; label: string; confirm: string; required?: boolean; onClose: () => void; onSubmit: (notes: string) => Promise<void> }) {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <Modal open onClose={onClose} title={title} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button loading={saving} disabled={required && notes.trim().length < 3} onClick={async () => { setSaving(true); try { await onSubmit(notes); } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); } }}>{confirm}</Button></>}>
      <FormField label={label} required={required}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></FormField>
    </Modal>
  );
}

function InspectModal({ task, onClose, onDone }: { task: HousekeepingTask; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState<'pass' | 'fail' | null>(null);
  const submit = async (passed: boolean) => {
    setSaving(passed ? 'pass' : 'fail');
    try {
      await hkInspect(task.id, passed, notes || undefined);
      toast.success(passed ? `Room ${task.room.number} approved and back on sale.` : `Room ${task.room.number} sent back for re-cleaning.`);
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(null); }
  };
  return (
    <Modal open onClose={onClose} title={`Inspect room ${task.room.number}`} footer={<>
      <Button variant="danger" loading={saving === 'fail'} disabled={notes.trim().length < 3} onClick={() => void submit(false)}><XCircle size={14} /> Fail — re-clean</Button>
      <Button loading={saving === 'pass'} onClick={() => void submit(true)}><CheckCircle2 size={14} /> Approve</Button>
    </>}>
      <p className="mb-3 text-sm text-muted">Cleaned by {task.assignee?.name ?? '—'}{task.duration_minutes ? ` in ${task.duration_minutes} min` : ''}. Approving moves the room to Available (or Reserved if a guest arrives today).</p>
      <FormField label="Inspection notes" hint="Required when failing the inspection."><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></FormField>
    </Modal>
  );
}

function NewTaskModal({ staff, onClose, onDone }: { staff: { id: number; name: string }[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const rooms = useResource(() => roomList({ per_page: 200, active_only: true }).then((r) => r.data), []);
  const [form, setForm] = useState({ room_id: '', type: 'checkout_clean', priority: '' as Priority | '', scheduled_for: todayIso(), requires_inspection: true, assigned_to: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await hkCreate({
        room_id: Number(form.room_id), type: form.type, priority: form.priority || undefined, scheduled_for: form.scheduled_for,
        requires_inspection: form.requires_inspection, assigned_to: form.assigned_to ? Number(form.assigned_to) : undefined, notes: form.notes || undefined,
      });
      toast.success('Task created.');
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="New housekeeping task" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={!form.room_id}>Create task</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Room" required>
          <select className="lx-input" value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value })}>
            <option value="">Select…</option>
            {rooms.data?.map((r) => <option key={r.id} value={r.id}>{r.number} · {ROOM_STATUS_META[r.status].label}</option>)}
          </select>
        </FormField>
        <FormField label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} options={['checkout_clean', 'stayover', 'deep_clean', 'turndown'].map((v) => ({ value: v, label: humanize(v) }))} /></FormField>
        <FormField label="Priority" hint="Blank = automatic (urgent if a guest arrives today)">
          <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })} options={[{ value: '', label: 'Automatic' }, ...PRIORITIES.map((p) => ({ value: p, label: humanize(p) }))]} />
        </FormField>
        <FormField label="Scheduled for"><Input type="date" min={todayIso()} value={form.scheduled_for} onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })} /></FormField>
        <FormField label="Assign to" className="col-span-2">
          <Select value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} options={[{ value: '', label: 'Leave unassigned' }, ...staff.map((s) => ({ value: s.id, label: s.name }))]} />
        </FormField>
        <div className="col-span-2"><CheckboxField label="Requires supervisor inspection" checked={form.requires_inspection} onChange={(v) => setForm({ ...form, requires_inspection: v })} /></div>
        <FormField label="Notes" className="col-span-2"><Textarea className="min-h-16" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></FormField>
      </div>
    </Modal>
  );
}

function ReportIssueModal({ task, onClose, onDone }: { task: HousekeepingTask; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ title: '', description: '', category: 'general', priority: 'normal' as Priority, blocks_room: false });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      const r = await hkReportIssue(task.id, form);
      toast.success(`Maintenance request ${r.reference} logged.`);
      onDone();
    } catch (e) { toast.error(errorText(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Report issue · room ${task.room.number}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} loading={saving} disabled={form.title.trim().length < 3}><Sparkles size={13} /> Send to maintenance</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="What's wrong?" required className="col-span-2"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Shower drain blocked" /></FormField>
        <FormField label="Category"><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={MT_CATEGORIES.map((c) => ({ value: c, label: humanize(c) }))} /></FormField>
        <FormField label="Priority"><Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })} options={PRIORITIES.map((p) => ({ value: p, label: humanize(p) }))} /></FormField>
        <FormField label="Details" className="col-span-2"><Textarea className="min-h-16" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></FormField>
        <div className="col-span-2"><CheckboxField label="Room cannot be sold until repaired" checked={form.blocks_room} onChange={(v) => setForm({ ...form, blocks_room: v })} /></div>
      </div>
    </Modal>
  );
}
