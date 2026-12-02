import { useMemo, useState, type DragEvent } from 'react';
import dayjs from 'dayjs';
import { CalendarRange, ChevronLeft, ChevronRight, MousePointerClick, Move } from 'lucide-react';

import { reservationMove, timelineFetch, type TimelineData } from '../../api/reservations';
import { roomTypeList } from '../../api/rooms';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { useOperationsRefresh } from '../../app/useOperationsChannel';
import { can } from '../../lib/permissions';
import { addDaysIso, formatDate, todayIso } from '../../lib/format';
import { ROOM_STATUS_META } from '../../lib/roomStatus';
import type { RoomStatusValue } from '../../api/rooms';
import { RESERVATION_META } from '../../lib/statusMeta';
import { errorText, useResource } from '../../lib/useResource';
import { PageHeader, Skeleton } from '../../components/ui/Structure';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Modal';
import { ErrorState } from '../../components/ui/Stat';
import { EmptyState } from '../../components/ui/EmptyState';
import { ReservationForm } from '../reservations/ReservationForm';
import { ReservationDrawer } from '../reservations/ReservationsPage';

const CELL = 46; // px per night
const ROW = 40;
type Block = TimelineData['blocks'][number];

/**
 * Rooms × nights. Blocks are reservation_rooms straight from the API.
 * Drag across free cells to book; drag a pending/confirmed block to move
 * it — the server re-checks availability under lock before accepting.
 */
export function TimelinePage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = can(user, 'reservations.manage');

  const [from, setFrom] = useState(() => addDaysIso(todayIso(), -2));
  const [days, setDays] = useState(21);
  const [roomTypeId, setRoomTypeId] = useState('');
  const [floor, setFloor] = useState('');
  const [showDeparted, setShowDeparted] = useState(true);

  const { data, loading, error, refresh, reload } = useResource(
    () => timelineFetch({
      from, days,
      room_type_id: roomTypeId ? Number(roomTypeId) : undefined,
      floor: floor ? Number(floor) : undefined,
      status: showDeparted ? undefined : 'pending,confirmed,checked_in',
    }),
    [from, days, roomTypeId, floor, showDeparted],
  );
  const types = useResource(roomTypeList, []);
  useOperationsRefresh(['reservations', 'frontdesk', 'rooms'], refresh);

  const [openId, setOpenId] = useState<number | null>(null);
  const [selection, setSelection] = useState<{ roomId: number; start: number; end: number } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [newBooking, setNewBooking] = useState<{ room_ids: number[]; check_in: string; check_out: string } | null>(null);
  const [pendingMove, setPendingMove] = useState<{ block: Block; roomId: number; checkIn: string } | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [moving, setMoving] = useState(false);

  const dates = useMemo(() => Array.from({ length: days }, (_, i) => addDaysIso(from, i)), [from, days]);
  const blocksByRoom = useMemo(() => {
    const m = new Map<number, Block[]>();
    data?.blocks.forEach((b) => m.set(b.room_id, [...(m.get(b.room_id) ?? []), b]));
    return m;
  }, [data]);
  const roomById = useMemo(() => new Map(data?.rooms.map((r) => [r.id, r]) ?? []), [data]);
  const floors = useMemo(() => [...new Set(data?.rooms.map((r) => r.floor) ?? [])].sort((a, b) => a - b), [data]);

  /** Does [inDate, outDate) collide with another active block in that room? */
  const collides = (roomId: number, inDate: string, outDate: string, ignoreReservation?: number) =>
    (blocksByRoom.get(roomId) ?? []).some((b) => b.reservation_id !== ignoreReservation && b.status !== 'checked_out' && b.check_in_date < outDate && b.check_out_date > inDate);

  const occupancy = useMemo(() => {
    if (!data) return [];
    const total = Math.max(1, data.rooms.length);
    return dates.map((d) => Math.round((data.blocks.filter((b) => b.check_in_date <= d && b.check_out_date > d).length / total) * 100));
  }, [data, dates]);

  /* Selection to book ------------------------------------------------- */
  const startSelect = (roomId: number, idx: number) => {
    if (!canManage || dates[idx] < todayIso()) return;
    setSelecting(true);
    setSelection({ roomId, start: idx, end: idx });
  };
  const extendSelect = (roomId: number, idx: number) => {
    if (selecting && selection && selection.roomId === roomId && idx >= selection.start) setSelection({ ...selection, end: idx });
  };
  const finishSelect = () => {
    if (!selecting || !selection) return;
    setSelecting(false);
    const checkIn = dates[selection.start];
    const checkOut = addDaysIso(dates[selection.end], 1);
    if (collides(selection.roomId, checkIn, checkOut)) {
      toast.warning('That range overlaps an existing booking for this room.');
      setSelection(null);
      return;
    }
    if (roomById.get(selection.roomId)?.status === 'maintenance') {
      toast.warning('This room is under maintenance and cannot be reserved.');
      setSelection(null);
      return;
    }
    setNewBooking({ room_ids: [selection.roomId], check_in: checkIn, check_out: checkOut });
    setSelection(null);
  };

  /* Drag & drop move -------------------------------------------------- */
  const onDragStart = (e: DragEvent, b: Block) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const grabbedNight = Math.floor((e.clientX - rect.left) / CELL);
    const visibleStartIdx = Math.max(0, dayjs(b.check_in_date).diff(from, 'day'));
    const blockStartIdx = dayjs(b.check_in_date).diff(from, 'day');
    setDragOffset(grabbedNight + (visibleStartIdx - blockStartIdx));
    e.dataTransfer.setData('text/plain', String(b.id));
    e.dataTransfer.effectAllowed = 'move';
  };
  const onDrop = (e: DragEvent, roomId: number, idx: number) => {
    e.preventDefault();
    const block = data?.blocks.find((b) => b.id === Number(e.dataTransfer.getData('text/plain')));
    if (!block) return;
    const checkIn = addDaysIso(from, idx - dragOffset);
    const checkOut = addDaysIso(checkIn, block.nights);
    if (checkIn === block.check_in_date && roomId === block.room_id) return;
    if (checkIn < todayIso()) { toast.warning('A stay cannot be moved into the past.'); return; }
    if (collides(roomId, checkIn, checkOut, block.reservation_id)) { toast.warning('Conflict: the target room is booked for part of that stay.'); return; }
    if (roomById.get(roomId)?.status === 'maintenance') { toast.warning('Target room is under maintenance.'); return; }
    setPendingMove({ block, roomId, checkIn });
  };
  const confirmMove = async () => {
    if (!pendingMove) return;
    setMoving(true);
    try {
      await reservationMove(pendingMove.block.reservation_id, {
        reservation_room_id: pendingMove.block.id,
        room_id: pendingMove.roomId,
        check_in: pendingMove.checkIn !== pendingMove.block.check_in_date ? pendingMove.checkIn : undefined,
      });
      toast.success(`${pendingMove.block.reference} moved. Price re-quoted if the dates or room type changed.`);
      setPendingMove(null);
      void refresh();
    } catch (err) {
      toast.error(errorText(err, 'Move rejected'));
      setPendingMove(null);
      void refresh();
    } finally {
      setMoving(false);
    }
  };

  const today = todayIso();

  return (
    <div className="px-8 py-8" onMouseUp={finishSelect} onMouseLeave={() => { if (selecting) { setSelecting(false); setSelection(null); } }}>
      <PageHeader
        title="Booking Timeline"
        description="Drag across free nights to book. Drag a stay to move it."
        actions={
          <div className="flex items-center gap-1">
            <Button size="sm" variant="secondary" aria-label="Earlier" onClick={() => setFrom(addDaysIso(from, -7))}><ChevronLeft size={14} /></Button>
            <Button size="sm" variant="secondary" onClick={() => setFrom(addDaysIso(todayIso(), -2))}>Today</Button>
            <Button size="sm" variant="secondary" aria-label="Later" onClick={() => setFrom(addDaysIso(from, 7))}><ChevronRight size={14} /></Button>
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="date" className="lx-input h-9 w-40" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="Start date" />
        <select className="lx-input h-9 w-28" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Window">
          <option value={14}>14 days</option><option value={21}>21 days</option><option value={31}>31 days</option>
        </select>
        <select className="lx-input h-9 w-44" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)} aria-label="Room type">
          <option value="">All room types</option>
          {types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="lx-input h-9 w-32" value={floor} onChange={(e) => setFloor(e.target.value)} aria-label="Floor">
          <option value="">All floors</option>
          {(floor ? [Number(floor)] : floors).map((f) => <option key={f} value={f}>Floor {f}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={showDeparted} onChange={(e) => setShowDeparted(e.target.checked)} className="accent-accent-500" /> Show departed stays</label>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-muted">
          {(['pending', 'confirmed', 'checked_in', 'checked_out'] as const).map((s) => (
            <span key={s} className="flex items-center gap-1"><span className={`h-3 w-5 rounded border-l-4 ${RESERVATION_META[s].bar}`} />{RESERVATION_META[s].label}</span>
          ))}
          {canManage && <span className="flex items-center gap-1"><MousePointerClick size={12} /> drag to book · <Move size={12} /> drag to move</span>}
        </div>
      </div>

      {error && !data ? <ErrorState message={error} onRetry={() => void reload()} /> : loading && !data ? <Skeleton className="h-[480px]" /> : data && data.rooms.length === 0 ? (
        <div className="lx-panel p-10"><EmptyState icon={<CalendarRange size={18} />} title="No rooms match these filters" /></div>
      ) : data && (
        <div className="lx-panel overflow-auto select-none" style={{ maxHeight: 'calc(100vh - 240px)' }}>
          <div className="relative" style={{ width: 150 + days * CELL }}>
            {/* Header */}
            <div className="sticky top-0 z-20 flex border-b border-line bg-surface">
              <div className="sticky left-0 z-30 w-[150px] shrink-0 border-r border-line bg-surface px-3 py-2 text-xs font-medium text-muted">Room</div>
              {dates.map((d, i) => {
                const dd = dayjs(d);
                const weekend = dd.day() === 5 || dd.day() === 6;
                return (
                  <div key={d} style={{ width: CELL }} className={`shrink-0 border-r border-line/60 py-1 text-center ${d === today ? 'bg-accent-100 dark:bg-accent-400/15' : weekend ? 'bg-raised' : ''}`}>
                    <p className="text-[10px] font-semibold uppercase text-subtle">{dd.format('dd')}</p>
                    <p className={`text-xs font-bold tabular-nums ${d === today ? 'text-accent-700 dark:text-accent-300' : 'text-ink'}`}>{dd.format('D')}</p>
                    <p className="text-[9px] tabular-nums text-subtle" title="On-the-books occupancy in view">{occupancy[i]}%</p>
                  </div>
                );
              })}
            </div>

            {/* Rows */}
            {data.rooms.map((room) => {
              const status = ROOM_STATUS_META[room.status as RoomStatusValue];
              return (
                <div key={room.id} className="flex border-b border-line/70" style={{ height: ROW }}>
                  <div className="sticky left-0 z-10 flex w-[150px] shrink-0 items-center gap-2 border-r border-line bg-surface px-3">
                    <span className="h-6 w-1 rounded-full" style={{ background: room.room_type.color_hex }} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink tabular-nums">{room.number}</p>
                      <p className="flex items-center gap-1 truncate text-[10px] text-subtle"><span className={`h-1.5 w-1.5 rounded-full ${status?.dot}`} title={status?.label} />{room.room_type.name}</p>
                    </div>
                  </div>
                  <div className="relative flex">
                    {dates.map((d, idx) => {
                      const sel = selection && selection.roomId === room.id && idx >= selection.start && idx <= selection.end;
                      const past = d < today;
                      return (
                        <div
                          key={d}
                          style={{ width: CELL }}
                          className={`h-full shrink-0 border-r border-line/40 ${d === today ? 'bg-accent-50/60 dark:bg-accent-400/5' : ''} ${past ? 'bg-raised/40' : canManage ? 'cursor-crosshair hover:bg-info-100/50 dark:hover:bg-info-500/10' : ''} ${sel ? '!bg-info-100 dark:!bg-info-500/25' : ''} ${room.status === 'maintenance' && !past ? 'bg-[repeating-linear-gradient(135deg,transparent,transparent_5px,rgba(212,61,68,0.08)_5px,rgba(212,61,68,0.08)_10px)]' : ''}`}
                          onMouseDown={() => startSelect(room.id, idx)}
                          onMouseEnter={() => extendSelect(room.id, idx)}
                          onDragOver={(e) => { if (canManage) e.preventDefault(); }}
                          onDrop={(e) => onDrop(e, room.id, idx)}
                        />
                      );
                    })}
                    {(blocksByRoom.get(room.id) ?? []).map((b) => {
                      const startIdx = dayjs(b.check_in_date).diff(from, 'day');
                      const endIdx = dayjs(b.check_out_date).diff(from, 'day');
                      const left = Math.max(0, startIdx) * CELL;
                      const width = (Math.min(days, endIdx) - Math.max(0, startIdx)) * CELL;
                      if (width <= 0) return null;
                      const meta = RESERVATION_META[b.status];
                      const draggable = canManage && b.movable;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          draggable={draggable}
                          onDragStart={(e) => onDragStart(e, b)}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => setOpenId(b.reservation_id)}
                          title={`${b.guest} · ${b.reference}\n${formatDate(b.check_in_date)} → ${formatDate(b.check_out_date)} (${b.nights}n) · ${meta.label}`}
                          className={`absolute top-1 bottom-1 overflow-hidden rounded-md border-l-4 px-1.5 text-left text-[11px] font-semibold leading-tight shadow-sm ${meta.bar} ${draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${startIdx < 0 ? 'rounded-l-none' : ''}`}
                          style={{ left: left + 2, width: width - 4 }}
                        >
                          <span className="block truncate pt-0.5">{b.guest}</span>
                          <span className="block truncate text-[9px] font-medium opacity-75">{b.reference}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {newBooking && (
        <ReservationForm mode="create" prefill={newBooking} onClose={() => setNewBooking(null)} onSaved={() => { setNewBooking(null); void refresh(); }} />
      )}
      {openId && <ReservationDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void refresh()} />}
      <ConfirmDialog
        open={pendingMove !== null}
        title="Move reservation"
        busy={moving}
        confirmLabel="Move"
        onCancel={() => setPendingMove(null)}
        onConfirm={() => void confirmMove()}
        message={pendingMove && (
          <>Move <span className="font-semibold text-ink">{pendingMove.block.guest}</span> ({pendingMove.block.reference}) to room <span className="font-semibold text-ink">{roomById.get(pendingMove.roomId)?.number}</span>, {formatDate(pendingMove.checkIn)} → {formatDate(addDaysIso(pendingMove.checkIn, pendingMove.block.nights))}?
            <span className="mt-2 block text-xs">Availability is re-validated by the server. If the dates or room type change, the stay is re-priced with the current rules.</span></>
        )}
      />
    </div>
  );
}
