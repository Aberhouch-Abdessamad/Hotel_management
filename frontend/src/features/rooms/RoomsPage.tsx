import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bath, Bell, BedDouble, Building2, Check, ChefHat, Coffee, Laptop, Lock,
  Plus, Shirt, ShowerHead, Sparkles, Sun, Trash2, Tv, Wifi, Wind, Wine, Wrench, type LucideIcon,
} from 'lucide-react';

import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsEvent } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import { ROOM_STATUS_META, ROOM_STATUS_TRANSITIONS, RoomStatusPill } from '../../lib/roomStatus';
import {
  amenityCreate, amenityDelete, amenityList, roomCreate, roomDelete, roomList, roomUpdate,
  roomTransitionStatus, roomTypeCreate, roomTypeDelete, roomTypeDeletePhoto, roomTypeList,
  roomTypeUpdate, roomTypeUploadPhoto,
  type Amenity, type Room, type RoomStatusValue, type RoomType,
} from '../../api/rooms';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, SearchBox, type Column } from '../../components/ui/DataTable';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CheckboxField, FormField, Input, Textarea } from '../../components/ui/Form';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { WithPermission } from '../../components/layout/WithPermission';
import { ApiError, type Paginated } from '../../types/common';

type Tab = 'inventory' | 'types';

/** Seeder icon keys → lucide components. Unmapped keys fall back to Check. */
const AMENITY_ICONS: Record<string, LucideIcon> = {
  wifi: Wifi, tv: Tv, wind: Wind, wine: Wine, coffee: Coffee, lock: Lock,
  'shower-head': ShowerHead, bath: Bath, shirt: Shirt, laptop: Laptop, sun: Sun,
  building: Building2, 'chef-hat': ChefHat, bell: Bell, sparkles: Sparkles,
};

export function AmenityChip({ amenity, className = '' }: { amenity: Amenity; className?: string }) {
  const Icon = AMENITY_ICONS[amenity.icon ?? ''] ?? Check;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-medium text-muted ${className}`}
      title={amenity.name}
    >
      <Icon size={12} className="text-accent-500" />
      {amenity.name}
    </span>
  );
}

export function RoomsPage() {
  const [tab, setTab] = useState<Tab>('inventory');

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <PageHeader
        title="Rooms"
        description="Rooms, their status and room types."
      />

      <div className="mb-4 flex gap-1 border-b border-line">
        <button type="button" role="tab" aria-selected={tab === 'inventory'} className="lx-tab" onClick={() => setTab('inventory')}>
          Inventory
        </button>
        <button type="button" role="tab" aria-selected={tab === 'types'} className="lx-tab" onClick={() => setTab('types')}>
          Room types & amenities
        </button>
      </div>

      {tab === 'inventory' ? <RoomInventory /> : <RoomTypes />}
    </div>
  );
}

/* ----------------------------- Inventory -------------------------------- */

function RoomInventory() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = can(user, 'room-management.manage');

  const [data, setData] = useState<Paginated<Room> | null>(null);
  const [rows, setRows] = useState<Room[]>([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [types, setTypes] = useState<RoomType[]>([]);
  const [floors, setFloors] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<Room | 'new' | null>(null);
  const [statusTarget, setStatusTarget] = useState<Room | null>(null);
  const [deleting, setDeleting] = useState<Room | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await roomList({
        page,
        per_page: 15,
        search: search || undefined,
        status: statusFilter || undefined,
        room_type_id: typeFilter ? Number(typeFilter) : undefined,
        floor: floorFilter ? Number(floorFilter) : undefined,
      });
      setData(res);
      setRows(res.data);
      setFloors((prev) => {
        const next = [...new Set(res.data.map((r) => r.floor))].sort((a, b) => a - b);
        return prev.length > 0 && next.length === 0 ? prev : next;
      });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to load rooms');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, statusFilter, typeFilter, floorFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    roomTypeList().then(setTypes).catch(() => setTypes([]));
  }, []);

  // Realtime board: a colleague's status change patches this room in place.
  useOperationsEvent('room.status.changed', (payload) => {
    const { room_id: id, status, status_changed_at } = payload as {
      room_id?: number;
      status?: RoomStatusValue;
      status_changed_at?: string;
    };
    if (!id || !status) return;
    setRows((prev) => prev.map((r) =>
      r.id === id
        ? { ...r, status, status_changed_at: status_changed_at ?? r.status_changed_at }
        : r,
    ));
  });

  const patchRoom = (updated: Room) =>
    setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));

  const columns = useMemo<Column<Room>[]>(
    () => [
      {
        key: 'number',
        header: 'Room',
        sortValue: (r) => r.number,
        render: (r) => (
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-raised font-bold text-primary-700 dark:text-accent-300">
              {r.number}
            </span>
            <div>
              <p className="font-semibold">No. {r.number}</p>
              <p className="text-xs text-subtle">Floor {r.floor}{r.is_active ? '' : ' · archived'}</p>
            </div>
          </div>
        ),
      },
      {
        key: 'type',
        header: 'Category',
        sortValue: (r) => r.room_type.name,
        render: (r) => (
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.room_type.color_hex }} />
            <div>
              <p className="text-sm">{r.room_type.name}</p>
              <p className="text-xs text-subtle">{r.room_type.bed_configuration ?? '—'}</p>
            </div>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        sortValue: (r) => r.status,
        render: (r) => (
          <div className="space-y-1">
            <RoomStatusPill status={r.status} />
            {r.status_note && <p className="max-w-52 truncate text-xs text-subtle" title={r.status_note}>{r.status_note}</p>}
          </div>
        ),
      },
      { key: 'changed', header: 'Changed', sortValue: (r) => r.status_changed_at ?? '', render: (r) => formatDate(r.status_changed_at, true) },
      { key: 'cleaned', header: 'Last cleaned', sortValue: (r) => r.last_cleaned_at ?? '', render: (r) => formatDate(r.last_cleaned_at) },
      {
        key: 'actions',
        header: '',
        headerClassName: 'w-px',
        className: 'text-right',
        render: (r) => (
          <div className="flex justify-end gap-1.5">
            {canManage && (
              <>
                <Button variant="secondary" size="sm" onClick={() => setEditing(r)}>Edit</Button>
                <Button variant="secondary" size="sm" onClick={() => setStatusTarget(r)}>Status</Button>
                <Button variant="danger" size="sm" onClick={() => setDeleting(r)}>Delete</Button>
              </>
            )}
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(r) => r.id}
        page={data}
        onPageChange={setPage}
        emptyIcon={<BedDouble size={18} />}
        emptyTitle="No rooms match these filters"
        emptyDescription="Adjust the filters or add a room to the inventory."
        toolbar={
          <>
            <SearchBox value={search} onChange={(v) => { setPage(1); setSearch(v); }} placeholder="Room number or category…" className="w-56" />
            <select className="lx-input h-10 w-44" value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }} aria-label="Filter by status">
              <option value="">All statuses</option>
              {Object.entries(ROOM_STATUS_META).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </select>
            <select className="lx-input h-10 w-44" value={typeFilter} onChange={(e) => { setPage(1); setTypeFilter(e.target.value); }} aria-label="Filter by category">
              <option value="">All categories</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select className="lx-input h-10 w-32" value={floorFilter} onChange={(e) => { setPage(1); setFloorFilter(e.target.value); }} aria-label="Filter by floor">
              <option value="">All floors</option>
              {floors.map((f) => <option key={f} value={f}>Floor {f}</option>)}
            </select>
            {canManage && (
              <Button className="ml-auto" onClick={() => setEditing('new')}>
                <Plus size={15} /> New room
              </Button>
            )}
          </>
        }
      />

      {editing && (
        <RoomFormModal
          target={editing}
          types={types}
          onClose={() => setEditing(null)}
          onSaved={(updated) => {
            setEditing(null);
            if (updated) patchRoom(updated);
            void load();
          }}
        />
      )}

      {statusTarget && (
        <StatusChangeModal
          room={statusTarget}
          onClose={() => setStatusTarget(null)}
          onSaved={(updated) => {
            patchRoom(updated);
            setStatusTarget(null);
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Archive room"
        message={`Archiving room ${deleting?.number} keeps historical reservations intact (soft delete). Confirm?`}
        confirmLabel="Archive"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await roomDelete(deleting.id);
            toast.success(`Room ${deleting.number} archived.`);
            setDeleting(null);
            await load();
          } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'Delete failed');
          }
        }}
      />
    </>
  );
}

function RoomFormModal({
  target,
  types,
  onClose,
  onSaved,
}: {
  target: Room | 'new';
  types: RoomType[];
  onClose: () => void;
  onSaved: (updated?: Room) => void;
}) {
  const toast = useToast();
  const isNew = target === 'new';

  const [typeId, setTypeId] = useState(isNew ? String(types[0]?.id ?? '') : String(target.room_type.id));
  const [number, setNumber] = useState(isNew ? '' : target.number);
  const [floor, setFloor] = useState(isNew ? '1' : String(target.floor));
  const [description, setDescription] = useState(isNew ? '' : (target.description ?? ''));
  const [isActive, setIsActive] = useState(isNew ? true : target.is_active);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      if (isNew) {
        await roomCreate({
          room_type_id: Number(typeId), number, floor: Number(floor),
          description: description || undefined, is_active: isActive,
        });
        toast.success(`Room ${number.toUpperCase()} added.`);
      } else {
        const updated = await roomUpdate((target as Room).id, {
          room_type_id: Number(typeId), number, floor: Number(floor),
          description: description || undefined, is_active: isActive,
        });
        toast.success('Room updated.');
        onSaved(updated); // pass through, then parent's load()
        return;
      }
      onSaved();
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
      title={isNew ? 'New room' : `Edit room ${target.number}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy}>{isNew ? 'Create room' : 'Save changes'}</Button>
        </>
      }
    >
      {types.length === 0 && (
        <p className="mb-4 rounded-lg border border-warn-300 bg-warn-100 px-3 py-2 text-xs text-warn-700 dark:border-warn-500/40 dark:bg-warn-500/15 dark:text-warn-300">
          No room categories exist yet — create one in the “Room types” tab first.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Category" required error={errors.room_type_id?.[0]}>
          <select className="lx-input" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name} — {formatMoney(t.base_price)}</option>)}
          </select>
        </FormField>
        <FormField label="Room number" required error={errors.number?.[0]} hint="Uppercased automatically.">
          <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. 412" />
        </FormField>
        <FormField label="Floor" required error={errors.floor?.[0]}>
          <Input type="number" min={0} max={60} value={floor} onChange={(e) => setFloor(e.target.value)} />
        </FormField>
        <FormField label="Description" error={errors.description?.[0]}>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional internal notes…" />
        </FormField>
      </div>
      <div className="mt-4">
        <CheckboxField label="Active (bookable inventory)" checked={isActive} onChange={setIsActive} />
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-subtle">
        <Wrench size={12} /> Lifecycle status changes always go through the “Status” action so they stay audited and streamed.
      </p>
    </Modal>
  );
}

function StatusChangeModal({
  room,
  onClose,
  onSaved,
}: {
  room: Room;
  onClose: () => void;
  onSaved: (updated: Room) => void;
}) {
  const toast = useToast();
  const allowed = ROOM_STATUS_TRANSITIONS[room.status];
  const [target, setTarget] = useState<RoomStatusValue | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await roomTransitionStatus(room.id, target, note || undefined);
      toast.success(`Room ${room.number} → ${ROOM_STATUS_META[target].label}.`);
      onSaved(updated);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Transition failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Status · room ${room.number}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy} disabled={!target}>Apply transition</Button>
        </>
      }
    >
      <p className="mb-4 flex items-center gap-2 text-sm text-muted">
        Current state:
        <RoomStatusPill status={room.status} />
        {room.status_changed_at && <span className="ml-1 text-xs text-subtle">since {formatDate(room.status_changed_at, true)}</span>}
      </p>

      {allowed.length === 0 ? (
        <p className="rounded-lg border border-warn-300 bg-warn-100 px-3 py-2 text-sm text-warn-700 dark:border-warn-500/40 dark:bg-warn-500/15 dark:text-warn-300">
          This room state has no manual transitions available.
        </p>
      ) : (
        <>
          <p className="lx-label">Move to</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {allowed.map((s) => {
              const meta = ROOM_STATUS_META[s];
              const Icon = meta.icon;
              return (
                <label
                  key={s}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                    target === s ? 'border-accent-400 bg-accent-50 dark:bg-accent-900/30' : 'border-line bg-surface hover:bg-raised'
                  }`}
                >
                  <input type="radio" name="status-target" className="h-4 w-4 accent-accent-500" checked={target === s} onChange={() => setTarget(s)} />
                  <Icon size={15} className="text-muted" />
                  <span className="font-medium text-ink">{meta.label}</span>
                </label>
              );
            })}
          </div>

          <FormField className="mt-4" label="Status note (optional)" hint="Shown on the room board; max 500 chars.">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. DND until 15:00" />
          </FormField>

          {error && (
            <p className="mt-3 rounded-lg border border-danger-300 bg-danger-100 px-3 py-2 text-xs text-danger-700 dark:border-danger-500/40 dark:bg-danger-500/15 dark:text-danger-300">
              {error}
            </p>
          )}
          <p className="mt-3 text-[11px] text-subtle">
            Transitions are validated against the lifecycle (e.g. a room cannot return to “Available” before cleaning) and every change is logged.
          </p>
        </>
      )}
    </Modal>
  );
}

/* ----------------------------- Types tab -------------------------------- */

function RoomTypes() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = can(user, 'room-management.manage');

  const [types, setTypes] = useState<RoomType[]>([]);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<RoomType | 'new' | null>(null);
  const [photoTarget, setPhotoTarget] = useState<RoomType | null>(null);
  const [deleting, setDeleting] = useState<RoomType | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, a] = await Promise.all([roomTypeList(), amenityList()]);
      setTypes(t);
      setAmenities(a);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to load room types');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <WithPermission permissions={['room-management.view']}>
        <AmenityManager amenities={amenities} canManage={canManage} onChanged={load} />
      </WithPermission>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {loading && Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="lx-panel h-64 animate-pulse" />
        ))}
        {!loading && types.map((t) => {
          const photos = Array.isArray(t.photos) ? t.photos : [];
          const cover = photos[0]?.url ?? null;
          return (
            <div key={t.id} className="lx-panel flex flex-col overflow-hidden">
              <div className="relative h-28 shrink-0 bg-raised">
                {cover ? (
                  <img src={cover} alt={t.name} className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <div className="grid h-full w-full place-items-center" style={{ backgroundColor: `${t.color_hex}22` }}>
                    <BedDouble size={26} style={{ color: t.color_hex }} />
                  </div>
                )}
                <span
                  className="absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-medium text-white"
                  style={{ backgroundColor: t.color_hex }}
                >
                  {t.name}
                </span>
                {!t.is_active && (
                  <span className="absolute right-3 top-3"><Badge tone="danger">Disabled</Badge></span>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-baseline justify-between">
                  <p className="text-lg font-extrabold text-ink">{formatMoney(t.base_price)}<span className="text-xs font-medium text-subtle"> / night</span></p>
                  <p className="text-[11px] text-subtle">{t.rooms_count ?? 0} room(s)</p>
                </div>

                {t.description && <p className="line-clamp-2 text-xs leading-relaxed text-muted">{t.description}</p>}

                <div className="flex w-full flex-wrap gap-x-3 gap-y-1 text-[11px] text-subtle">
                  <span>Up to {t.max_occupancy} guests</span>
                  <span>· {t.size_sqm ? `${t.size_sqm} m²` : '—'}</span>
                  <span>· {t.bed_configuration ?? '—'}</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
            {(Array.isArray(t.amenities) ? t.amenities : []).slice(0, 6).map((a) => (
              <AmenityChip key={a.id} amenity={a} />
            ))}
            {(Array.isArray(t.amenities) ? t.amenities : []).length > 6 && (
              <span className="inline-flex items-center text-[11px] text-subtle">
                +{(Array.isArray(t.amenities) ? t.amenities : []).length - 6} more
              </span>
            )}
                </div>

                <div className="mt-auto flex justify-end gap-1.5 border-t border-line pt-3">
                  {canManage && (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => setPhotoTarget(t)}><Sparkles size={13} /> Photos</Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditing(t)}>Edit</Button>
                      <Button variant="danger" size="sm" disabled={(t.rooms_count ?? 0) > 0} onClick={() => setDeleting(t)}><Trash2 size={13} /></Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!loading && types.length === 0 && (
        <div className="lx-panel mt-4 flex flex-col items-center gap-2 p-10 text-center">
          <BedDouble size={20} className="text-subtle" />
          <p className="font-semibold text-ink">No room categories yet</p>
          <p className="text-sm text-subtle">Categories drive pricing and availability for reservations.</p>
        </div>
      )}

      {canManage && (
        <div className="mt-4">
          <Button onClick={() => setEditing('new')}><Plus size={15} /> New room type</Button>
        </div>
      )}

      {editing && (
        <RoomTypeFormModal
          target={editing}
          amenities={amenities}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load(); }}
        />
      )}

      {photoTarget && (
        <PhotosModal
          roomType={photoTarget}
          onClose={async () => { setPhotoTarget(null); await load(); }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete room type"
        message={`Delete ${deleting?.name}? Types still assigned to rooms cannot be deleted.`}
        confirmLabel="Delete type"
        danger
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusy(true);
          try {
            await roomTypeDelete(deleting.id);
            toast.success('Room type deleted.');
            setDeleting(null);
            await load();
          } catch (e) {
            toast.error(e instanceof ApiError ? e.message : 'Delete failed');
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

function AmenityManager({
  amenities,
  canManage,
  onChanged,
}: {
  amenities: Amenity[];
  canManage: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await amenityCreate({ name: name.trim() });
      toast.success('Amenity added.');
      setName('');
      await onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? (e.errors?.name?.[0] ?? e.message) : 'Failed to add amenity');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lx-panel mb-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-1 text-xs font-bold text-muted">Amenities</p>
        {amenities.map((a) => (
          <span key={a.id} className="group inline-flex items-center gap-1">
            <AmenityChip amenity={a} />
            {canManage && (
              <button
                type="button"
                aria-label={`Delete ${a.name}`}
                className="rounded-full p-0.5 text-subtle opacity-70 transition-opacity hover:text-danger-500 hover:opacity-100 group-hover:opacity-100"
                onClick={async () => {
                  try {
                    await amenityDelete(a.id);
                    toast.success('Amenity removed.');
                    await onChanged();
                  } catch (e) {
                    toast.error(e instanceof ApiError ? e.message : 'Delete failed');
                  }
                }}
              >
                <Trash2 size={11} />
              </button>
            )}
          </span>
        ))}
        {amenities.length === 0 && <p className="text-xs text-subtle">No amenities in the catalogue yet.</p>}
        {canManage && (
          <div className="ml-auto flex items-center gap-1.5">
            <Input
              className="h-9 w-48"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
              placeholder="New amenity, e.g. EV Charger"
            />
            <Button size="sm" onClick={add} loading={busy}><Plus size={13} /> Add</Button>
          </div>
        )}
      </div>
    </div>
  );
}

function RoomTypeFormModal({
  target,
  amenities,
  onClose,
  onSaved,
}: {
  target: RoomType | 'new';
  amenities: Amenity[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const isNew = target === 'new';

  const [name, setName] = useState(isNew ? '' : (target as RoomType).name);
  const [description, setDescription] = useState(isNew ? '' : ((target as RoomType).description ?? ''));
  const [basePrice, setBasePrice] = useState(isNew ? '' : String((target as RoomType).base_price));
  const [baseOccupancy, setBaseOccupancy] = useState(String(isNew ? 2 : (target as RoomType).base_occupancy));
  const [maxOccupancy, setMaxOccupancy] = useState(String(isNew ? 2 : (target as RoomType).max_occupancy));
  const [sizeSqm, setSizeSqm] = useState(isNew ? '' : String((target as RoomType).size_sqm ?? ''));
  const [bedConfig, setBedConfig] = useState(isNew ? '' : ((target as RoomType).bed_configuration ?? ''));
  const [colorHex, setColorHex] = useState(isNew ? '#c8a24b' : (target as RoomType).color_hex);
  const [isActive, setIsActive] = useState(isNew ? true : (target as RoomType).is_active);
  const [picked, setPicked] = useState<number[]>(() => {
    if (isNew) return [];
    const amenities = (target as RoomType).amenities;
    return Array.isArray(amenities) ? amenities.map((a) => a.id) : [];
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const toggle = (id: number) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async () => {
    setBusy(true);
    setErrors({});
    const payload = {
      name: name.trim(),
      description: description || undefined,
      base_price: Number(basePrice),
      base_occupancy: Number(baseOccupancy),
      max_occupancy: Number(maxOccupancy),
      size_sqm: sizeSqm ? Number(sizeSqm) : null,
      bed_configuration: bedConfig || null,
      color_hex: colorHex,
      is_active: isActive,
      amenities: picked,
    };
    try {
      if (isNew) {
        await roomTypeCreate(payload);
        toast.success('Room type created.');
      } else {
        await roomTypeUpdate((target as RoomType).id, payload);
        toast.success('Room type updated.');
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
      wide
      onClose={onClose}
      title={isNew ? 'New room type' : `Edit room type · ${target.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy}>{isNew ? 'Create type' : 'Save changes'}</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Name" required error={errors.name?.[0]}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Deluxe King" />
        </FormField>
        <FormField label="Bed configuration" error={errors.bed_configuration?.[0]}>
          <Input value={bedConfig} onChange={(e) => setBedConfig(e.target.value)} placeholder="e.g. 1 King Bed + Sofa Bed" />
        </FormField>
        <FormField label="Nightly rate (USD)" required error={errors.base_price?.[0]}>
          <Input type="number" min={0} step="0.01" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Base guests" required error={errors.base_occupancy?.[0]}>
            <Input type="number" min={1} max={20} value={baseOccupancy} onChange={(e) => setBaseOccupancy(e.target.value)} />
          </FormField>
          <FormField label="Max guests" required error={errors.max_occupancy?.[0]}>
            <Input type="number" min={1} max={20} value={maxOccupancy} onChange={(e) => setMaxOccupancy(e.target.value)} />
          </FormField>
        </div>
        <FormField label="Size (m²)" error={errors.size_sqm?.[0]}>
          <Input type="number" min={5} max={2000} value={sizeSqm} onChange={(e) => setSizeSqm(e.target.value)} />
        </FormField>
        <FormField label="Board color" hint="Used as the category accent across boards.">
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Pick category color"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded-md border border-line bg-surface"
            />
            <Input value={colorHex} onChange={(e) => setColorHex(e.target.value)} className="font-mono text-xs" />
          </div>
        </FormField>
      </div>

      <FormField className="mt-4" label="Description" error={errors.description?.[0]}>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="How the property describes this category to guests…" />
      </FormField>

      <div className="mt-4">
        <p className="lx-label">Amenities</p>
        {amenities.length === 0 ? (
          <p className="text-xs text-subtle">The amenity catalogue is empty.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {amenities.map((a) => (
              <CheckboxField key={a.id} label={a.name} checked={picked.includes(a.id)} onChange={() => toggle(a.id)} />
            ))}
          </div>
        )}
      </div>

      <div className="mt-4">
        <CheckboxField label="Active (bookable)" checked={isActive} onChange={setIsActive} />
      </div>
    </Modal>
  );
}

function PhotosModal({ roomType, onClose }: { roomType: RoomType; onClose: () => void | Promise<void> }) {
  const toast = useToast();
  const [photos, setPhotos] = useState(roomType.photos as any[]);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    roomTypeList().then((all) => {
      const fresh = all.find((t) => t.id === roomType.id);
      setPhotos(fresh && Array.isArray(fresh.photos) ? fresh.photos : []);
    }).catch(() => setPhotos([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomType.id]);

  const upload = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const photo = await roomTypeUploadPhoto(roomType.id, file, caption || undefined);
      setPhotos((prev) => [...prev, photo]);
      setFile(null);
      setCaption('');
      toast.success('Photo uploaded.');
    } catch (e) {
      toast.error(e instanceof ApiError ? (e.errors?.photo?.[0] ?? e.message) : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (photoId: number) => {
    try {
      await roomTypeDeletePhoto(roomType.id, photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      toast.success('Photo removed.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Delete failed');
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Photos · ${roomType.name}`}
      footer={<Button variant="secondary" onClick={onClose}>Done</Button>}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm text-subtle">No photos yet — add the first one below.</p>
        )}
        {photos.map((p) => (
          <div key={p.id} className="group relative overflow-hidden rounded-xl border border-line">
            <img src={p.url} alt={p.caption ?? roomType.name} className="h-24 w-full object-cover" loading="lazy" />
            <button
              type="button"
              aria-label={`Delete photo ${p.caption ?? p.id}`}
              className="absolute right-1.5 top-1.5 rounded-md bg-primary-950/70 p-1 text-white opacity-0 transition-opacity hover:bg-danger-500 group-hover:opacity-100"
              onClick={() => void remove(p.id)}
            >
              <Trash2 size={13} />
            </button>
            {p.caption && <p className="truncate border-t border-line bg-surface px-2 py-1 text-[10px] text-muted">{p.caption}</p>}
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-xl border border-line bg-raised p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Photo (jpg/png/webp ≤ 4MB)">
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="py-1.5"
            />
          </FormField>
          <FormField label="Caption (optional)">
            <Input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. King bed detail" />
          </FormField>
        </div>
        <div className="mt-2 flex justify-end">
          <Button size="sm" onClick={upload} loading={busy} disabled={!file}><Plus size={13} /> Upload</Button>
        </div>
      </div>
    </Modal>
  );
}
