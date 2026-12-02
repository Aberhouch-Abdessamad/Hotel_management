import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, IdCard, Phone, Plus, Trash2, Users } from 'lucide-react';

import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney, formatRelative } from '../../lib/format';
import {
  guestAddNote, guestCreate, guestDelete, guestDeleteNote, guestList, guestProfile,
  guestUpdate, GUEST_NOTE_CATEGORY_LABEL, ID_TYPES,
  type Guest, type GuestNoteCategory, type GuestProfile,
} from '../../api/guests';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, SearchBox, type Column } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { FormField, Input, Select, Textarea } from '../../components/ui/Form';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { ApiError, type Paginated } from '../../types/common';

const NOTE_TONE: Record<GuestNoteCategory, 'accent' | 'info' | 'danger' | 'neutral'> = {
  preference: 'accent',
  special_request: 'info',
  complaint: 'danger',
  note: 'neutral',
};

export function GuestsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = can(user, 'guests.manage');

  const [data, setData] = useState<Paginated<Guest> | null>(null);
  const [rows, setRows] = useState<Guest[]>([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [nationalityFilter, setNationalityFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<Guest | 'new' | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Guest | null>(null);

  const nationalities = useMemo(
    () => [...new Set(rows.map((r) => r.nationality).filter((n): n is string => Boolean(n)))].sort(),
    [rows],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await guestList({
        page,
        per_page: 12,
        search: search || undefined,
        nationality: nationalityFilter || undefined,
      });
      setData(res);
      setRows(res.data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to load guests');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, nationalityFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns = useMemo<Column<Guest>[]>(
    () => [
      {
        key: 'name',
        header: 'Guest',
        sortValue: (g) => g.full_name,
        render: (g) => (
          <button type="button" className="flex items-center gap-2.5 text-left" onClick={() => setViewingId(g.id)}>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-accent-100 text-[11px] font-bold text-accent-700 dark:bg-accent-900/40 dark:text-accent-300">
              {g.full_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('')}
            </span>
            <div>
              <p className="font-semibold text-ink transition-colors hover:text-accent-600 dark:hover:text-accent-300">{g.full_name}</p>
              <p className="text-xs text-subtle">{g.email ?? 'No email on file'}</p>
            </div>
          </button>
        ),
      },
      { key: 'phone', header: 'Phone', sortValue: (g) => g.phone ?? '', render: (g) => g.phone ?? '—' },
      {
        key: 'id',
        header: 'Identification',
        render: (g) => {
          if (!g.id_type && !g.id_number) return <span className="text-subtle">—</span>;
          const type = ID_TYPES.find((t) => t.value === g.id_type)?.label ?? g.id_type;
          return <span><BadgeCheck size={13} className="mr-1 inline text-accent-500" />{type} · {g.id_number}</span>;
        },
      },
      { key: 'nationality', header: 'Nationality', sortValue: (g) => g.nationality ?? '', render: (g) => g.nationality ?? '—' },
      { key: 'dob', header: 'Born', sortValue: (g) => g.date_of_birth ?? '', render: (g) => formatDate(g.date_of_birth) },
      {
        key: 'actions',
        header: '',
        headerClassName: 'w-px',
        className: 'text-right',
        render: (g) => (
          <div className="flex justify-end gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => setViewingId(g.id)}>Guest 360</Button>
            {canManage && (
              <>
                <Button variant="secondary" size="sm" onClick={() => setEditing(g)}>Edit</Button>
                <Button variant="danger" size="sm" onClick={() => setDeleting(g)}>Delete</Button>
              </>
            )}
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <PageHeader
        title="Guests"
        description="Guest profiles, preferences and stay history."
      />

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(g) => g.id}
        page={data}
        onPageChange={setPage}
        emptyIcon={<Users size={18} />}
        emptyTitle="No guests match"
        emptyDescription="Adjust the filters, or register this guest at their next stay."
        toolbar={
          <>
            <SearchBox value={search} onChange={(v) => { setPage(1); setSearch(v); }} placeholder="Name, email, phone or ID…" className="w-64" />
            <select
              className="lx-input h-10 w-44"
              value={nationalityFilter}
              onChange={(e) => { setPage(1); setNationalityFilter(e.target.value); }}
              aria-label="Filter by nationality"
            >
              <option value="">All nationalities</option>
              {nationalities.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            {canManage && (
              <Button className="ml-auto" onClick={() => setEditing('new')}>
                <Plus size={15} /> New guest
              </Button>
            )}
          </>
        }
      />

      {editing && (
        <GuestFormModal
          target={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load(); }}
        />
      )}

      {viewingId && (
        <Guest360Modal
          guestId={viewingId}
          onClose={async () => { setViewingId(null); await load(); }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Archive guest"
        message={`Archiving ${deleting?.full_name} preserves their reservation history (soft delete). Confirm?`}
        confirmLabel="Archive"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await guestDelete(deleting.id);
            toast.success('Guest archived.');
            setDeleting(null);
            await load();
          } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'Delete failed');
          }
        }}
      />
    </div>
  );
}

/* ------------------------------ Guest 360 ------------------------------- */

const NOTE_LABELS: { value: GuestNoteCategory; label: string }[] = (
  Object.entries(GUEST_NOTE_CATEGORY_LABEL) as [GuestNoteCategory, string][]
).map(([value, label]) => ({ value, label }));

function Guest360Modal({ guestId, onClose }: { guestId: number; onClose: () => void | Promise<void> }) {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = can(user, 'guests.manage');

  const [profile, setProfile] = useState<GuestProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noteCategory, setNoteCategory] = useState<GuestNoteCategory>('preference');
  const [noteContent, setNoteContent] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setProfile(await guestProfile(guestId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load guest profile');
    } finally {
      setLoading(false);
    }
  }, [guestId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addNote = async () => {
    if (!noteContent.trim()) return;
    setNoteBusy(true);
    try {
      await guestAddNote(guestId, { category: noteCategory, content: noteContent.trim() });
      setNoteContent('');
      toast.success('Note saved.');
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? (e.errors?.content?.[0] ?? e.message) : 'Failed to save note');
    } finally {
      setNoteBusy(false);
    }
  };

  const removeNote = async (noteId: number) => {
    try {
      await guestDeleteNote(guestId, noteId);
      toast.success('Note removed.');
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Delete failed');
    }
  };

  const guest = profile?.guest;

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Guest 360 · ${guest?.full_name ?? '…'}`}
      footer={
        <>
          {canManage && guest && (
            <Button variant="secondary" onClick={() => setEditOpen(true)}>Edit profile</Button>
          )}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }
    >
      {loading && <div className="h-64 animate-pulse rounded-xl bg-raised" />}
      {error && !loading && (
        <p className="rounded-lg border border-danger-300 bg-danger-100 px-3 py-2 text-sm text-danger-700 dark:border-danger-500/40 dark:bg-danger-500/15 dark:text-danger-300">
          {error}
        </p>
      )}

      {guest && (
        <div className="space-y-5">
          {/* Identity card */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-raised p-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent-100 text-lg font-bold text-accent-700 dark:bg-accent-900/40 dark:text-accent-300">
              {guest.full_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('')}
            </span>
            <div className="min-w-40 flex-1">
              <p className="text-base font-bold text-ink">{guest.full_name}</p>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>{guest.email ?? 'No email'}</span>
                <span className="flex items-center gap-1"><Phone size={11} /> {guest.phone ?? '—'}</span>
                {guest.id_number && (
                  <span className="flex items-center gap-1">
                    <IdCard size={11} />
                    {ID_TYPES.find((t) => t.value === guest.id_type)?.label ?? guest.id_type} · {guest.id_number}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {guest.nationality && <Badge tone="neutral">{guest.nationality}</Badge>}
              <Badge tone="accent">Guest since {formatDate(guest.created_at)}</Badge>
            </div>
          </div>

          {/* Lifetime stats */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="lx-panel p-4">
              <p className="text-xs font-medium text-subtle">Stays recorded</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">{profile?.stays.length ?? 0}</p>
            </div>
            <div className="lx-panel p-4">
              <p className="text-xs font-medium text-subtle">Lifetime billed</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">{formatMoney(profile?.lifetime_billed ?? 0)}</p>
            </div>
            <div className="lx-panel p-4">
              <p className="text-xs font-medium text-subtle">Lifetime paid</p>
              <p className="mt-1 text-2xl font-extrabold text-accent-600 dark:text-accent-300">{formatMoney(profile?.lifetime_spend ?? 0)}</p>
            </div>
          </div>

          {/* Stay history */}
          <div>
            <p className="lx-label">Stay history</p>
            {profile && profile.stays.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-subtle">
                No stays logged yet — history appears once reservations are created for this guest.
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-line">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-raised text-xs text-muted">
                      <th className="px-3 py-2 text-left">Reference</th>
                      <th className="px-3 py-2 text-left">Dates</th>
                      <th className="px-3 py-2 text-left">Room</th>
                      <th className="px-3 py-2 text-left">Status</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile?.stays.map((s) => (
                      <tr key={s.id} className="border-b border-line/60 last:border-0">
                        <td className="px-3 py-2 font-mono text-xs text-ink">{s.reference}</td>
                        <td className="px-3 py-2 text-muted">{formatDate(s.check_in)} → {formatDate(s.check_out)}</td>
                        <td className="px-3 py-2">#{s.room_number}</td>
                        <td className="px-3 py-2"><Badge tone="neutral">{s.status}</Badge></td>
                        <td className="px-3 py-2 text-right font-semibold text-ink">{formatMoney(s.total_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Preferences & notes */}
          <div>
            <p className="lx-label">Preferences, requests & complaints</p>
            <div className="space-y-2">
              {(Array.isArray(guest.notes_list) ? guest.notes_list : []).map((n) => (
                <div key={n.id} className="flex items-start gap-3 rounded-xl border border-line px-3.5 py-2.5">
                  <span className="mt-0.5 shrink-0">
                    <Badge tone={NOTE_TONE[n.category]}>
                      {GUEST_NOTE_CATEGORY_LABEL[n.category]}
                    </Badge>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-relaxed text-ink">{n.content}</p>
                    <p className="mt-0.5 text-[11px] text-subtle">
                      {(n as { created_by?: { name: string } | null }).created_by?.name ?? 'System'}
                      {' · '}
                      {formatRelative(n.created_at)}
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      aria-label="Delete note"
                      className="rounded-md p-1 text-subtle transition-colors hover:bg-raised hover:text-danger-500"
                      onClick={() => void removeNote(n.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
              {!Array.isArray(guest.notes_list) && (
                <p className="text-sm text-subtle">Loading notes…</p>
              )}
            </div>

            {canManage && (
              <div className="mt-3 rounded-xl border border-line bg-raised p-3">
                <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                  <FormField label="Category">
                    <Select
                      value={noteCategory}
                      onChange={(e) => setNoteCategory(e.target.value as GuestNoteCategory)}
                      options={NOTE_LABELS}
                    />
                  </FormField>
                  <FormField label="Add a note">
                    <div className="flex items-end gap-2">
                      <Textarea
                        className="min-h-10 flex-1"
                        rows={2}
                        value={noteContent}
                        onChange={(e) => setNoteContent(e.target.value)}
                        placeholder="e.g. Prefers high floor away from the elevator…"
                      />
                      <Button onClick={addNote} loading={noteBusy} disabled={!noteContent.trim()}>Save note</Button>
                    </div>
                  </FormField>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {editOpen && guest && (
        <GuestFormModal
          target={guest}
          onClose={() => setEditOpen(false)}
          onSaved={async () => { setEditOpen(false); await load(); }}
        />
      )}
    </Modal>
  );
}

/* ------------------------------- Guest form ------------------------------ */

function GuestFormModal({
  target,
  onClose,
  onSaved,
}: {
  target: Guest | 'new';
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const isNew = target === 'new';

  const [fullName, setFullName] = useState(isNew ? '' : (target as Guest).full_name);
  const [email, setEmail] = useState(isNew ? '' : ((target as Guest).email ?? ''));
  const [phone, setPhone] = useState(isNew ? '' : ((target as Guest).phone ?? ''));
  const [idType, setIdType] = useState(isNew ? '' : ((target as Guest).id_type ?? ''));
  const [idNumber, setIdNumber] = useState(isNew ? '' : ((target as Guest).id_number ?? ''));
  const [nationality, setNationality] = useState(isNew ? '' : ((target as Guest).nationality ?? ''));
  const [dob, setDob] = useState(isNew ? '' : ((target as Guest).date_of_birth ?? ''));
  const [initialPreference, setInitialPreference] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      if (isNew) {
        await guestCreate({
          full_name: fullName,
          email: email || undefined,
          phone: phone || undefined,
          id_type: idType || undefined,
          id_number: idNumber || undefined,
          nationality: nationality || undefined,
          date_of_birth: dob || undefined,
          initial_preference: initialPreference || undefined,
        });
        toast.success('Guest profile created.');
      } else {
        await guestUpdate((target as Guest).id, {
          full_name: fullName,
          email: email || undefined,
          phone: phone || undefined,
          id_type: idType || undefined,
          id_number: idNumber || undefined,
          nationality: nationality || undefined,
          date_of_birth: dob || undefined,
        });
        toast.success('Guest profile updated.');
      }
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors(e.errors ?? {});
        toast.error(e.errors ? 'Please fix the highlighted fields.' : e.message);
      } else {
        toast.error('Request failed');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'New guest profile' : `Edit guest · ${target.full_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy}>{isNew ? 'Create guest' : 'Save changes'}</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Full name" required error={errors.full_name?.[0]} className="sm:col-span-2">
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Amara Okafor" />
        </FormField>
        <FormField label="Email" error={errors.email?.[0]}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
        </FormField>
        <FormField label="Phone" error={errors.phone?.[0]} hint="International format with country code.">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 0100" />
        </FormField>
        <FormField label="ID type" hint="Document number is required once an ID type is set.">
          <Select
            value={idType}
            onChange={(e) => setIdType(e.target.value)}
            options={[{ value: '', label: 'Not provided' }, ...ID_TYPES]}
          />
        </FormField>
        <FormField label="ID number" error={errors.id_number?.[0]}>
          <Input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} placeholder="e.g. A08441732" />
        </FormField>
        <FormField label="Nationality" error={errors.nationality?.[0]}>
          <Input value={nationality} onChange={(e) => setNationality(e.target.value)} placeholder="e.g. Nigerian" />
        </FormField>
        <FormField label="Date of birth" error={errors.date_of_birth?.[0]}>
          <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
        </FormField>
        {isNew && (
          <FormField
            label="First impression / initial preference"
            className="sm:col-span-2"
            error={errors.initial_preference?.[0]}
            hint="Stored as a preference note on the profile — the team sees it at check-in."
          >
            <Textarea value={initialPreference} onChange={(e) => setInitialPreference(e.target.value)} placeholder="e.g. High floor, quiet room, feather-free pillows…" />
          </FormField>
        )}
      </div>

      {errors['id_type'] && <p className="mt-2 text-xs text-danger-500">{errors['id_type'][0]}</p>}
    </Modal>
  );
}
