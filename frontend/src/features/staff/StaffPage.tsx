import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, ShieldCheck, UserRound, Users } from 'lucide-react';

import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { can } from '../../lib/permissions';
import { humanizeKey } from '../../lib/format';
import {
  activityLogs, permissionGroups, roleCreate, roleDelete, roleList, roleUpdate,
  staffCreateUser, staffDeleteUser, staffListUsers, staffUpdateUser,
  type ActivityEntry, type Role, type StaffUser,
} from '../../api/staff';
import { PageHeader } from '../../components/ui/Structure';
import { DataTable, SearchBox, type Column } from '../../components/ui/DataTable';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { CheckboxField, FormField, Input } from '../../components/ui/Form';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { WithPermission } from '../../components/layout/WithPermission';
import { ApiError, type Paginated } from '../../types/common';
import { formatDate } from '../../lib/format';

type Tab = 'users' | 'roles';

export function StaffPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('users');

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <PageHeader
        title="Staff & Access"
        description="Team accounts, roles and permissions."
      />

      <div className="mb-4 flex gap-1 border-b border-line">
        <button type="button" role="tab" aria-selected={tab === 'users'} className="lx-tab" onClick={() => setTab('users')}>
          Team accounts
        </button>
        <WithPermission permissions={['roles.view']}>
          <button type="button" role="tab" aria-selected={tab === 'roles'} className="lx-tab" onClick={() => setTab('roles')}>
            Roles & permissions
          </button>
        </WithPermission>
      </div>

      {tab === 'users' && <UsersTab currentUserId={user?.id ?? 0} />}
      {tab === 'roles' && <RolesTab />}
    </div>
  );
}

/* ------------------------------- Team ---------------------------------- */

function UsersTab({ currentUserId }: { currentUserId: number }) {
  const toast = useToast();
  const canManage = can(useAuth().user, 'staff.manage');

  const [pageData, setPageData] = useState<Paginated<StaffUser> | null>(null);
  const [rows, setRows] = useState<StaffUser[]>([]);
  const [page, setPage] = useState(1);
  const [roles, setRoles] = useState<Role[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<StaffUser | 'new' | null>(null);
  const [deleting, setDeleting] = useState<StaffUser | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await staffListUsers({ page, per_page: 10, search: search || undefined, role: roleFilter || undefined });
      setPageData(res);
      setRows(res.data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to load staff accounts');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canManage) return;
    roleList().then(setRoles).catch(() => setRoles([]));
  }, [canManage]);

  const handleSaved = async () => {
    setEditing(null);
    await load();
  };

  const columns = useMemo<Column<StaffUser>[]>(
    () => [
      {
        key: 'name',
        header: 'Name',
        sortValue: (u) => u.name,
        render: (u) => (
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-800 text-[10px] font-bold text-white">
              {u.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('')}
            </span>
            <div>
              <p className="font-semibold">{u.name}</p>
              <p className="text-xs text-subtle">{u.email}</p>
            </div>
          </div>
        ),
      },
      {
        key: 'roles',
        header: 'Roles',
        render: (u) => (
          <div className="flex flex-wrap gap-1">
            {u.roles.map((r) => (
              <Badge key={r} tone="accent">{humanizeKey(r)}</Badge>
            ))}
          </div>
        ),
      },
      { key: 'phone', header: 'Phone', render: (u) => u.phone ?? '—', sortValue: (u) => u.phone ?? '' },
      {
        key: 'is_active',
        header: 'Status',
        sortValue: (u) => (u.is_active ? 0 : 1),
        render: (u) => (u.is_active ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Inactive</Badge>),
      },
      { key: 'last_login_at', header: 'Last sign-in', render: (u) => formatDate(u.last_login_at, true) },
      {
        key: 'actions',
        header: '',
        headerClassName: 'w-px',
        className: 'text-right',
        render: (u) =>
          canManage && (
            <div className="flex justify-end gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => setEditing(u)}>
                Edit
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={u.id === currentUserId || u.roles.includes('Super Admin')}
                onClick={() => setDeleting(u)}
              >
                Delete
              </Button>
            </div>
          ),
      },
    ],
    [canManage, currentUserId],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(u) => u.id}
        page={pageData}
        onPageChange={setPage}
        emptyIcon={<Users size={18} />}
        emptyTitle="No staff accounts match"
        emptyDescription="Adjust the filters or create a new team account."
        toolbar={
          <>
            <SearchBox value={search} onChange={(v) => { setPage(1); setSearch(v); }} placeholder="Search name or email…" className="w-64" />
            <select
              className="lx-input h-10 w-44"
              value={roleFilter}
              onChange={(e) => { setPage(1); setRoleFilter(e.target.value); }}
            >
              <option value="">All roles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.name}>{humanizeKey(r.name)}</option>
              ))}
            </select>
            {canManage && (
              <Button className="ml-auto" onClick={() => setEditing('new')}>
                <Plus size={15} /> New account
              </Button>
            )}
          </>
        }
      />

      {editing && (
        <UserFormModal
          target={editing}
          roles={roles}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete account"
        message={`Remove ${deleting?.name}'s account? This preserves the user record history via soft delete.`}
        confirmLabel="Delete"
        danger
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusy(true);
          try {
            await staffDeleteUser(deleting.id);
            toast.success('Account deleted.');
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

function UserFormModal({
  target,
  roles,
  onClose,
  onSaved,
}: {
  target: StaffUser | 'new';
  roles: Role[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isNew = target === 'new';

  const [name, setName] = useState(isNew ? '' : target.name);
  const [email, setEmail] = useState(isNew ? '' : target.email);
  const [phone, setPhone] = useState(isNew ? '' : (target.phone ?? ''));
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(isNew ? true : target.is_active);
  const [pickedRoles, setPickedRoles] = useState<string[]>(isNew ? [] : target.roles);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const toggleRole = (r: string) =>
    setPickedRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      if (isNew) {
        await staffCreateUser({ name, email, password, phone: phone || undefined, is_active: isActive, roles: pickedRoles });
        toast.success('Account created.');
      } else {
        await staffUpdateUser((target as StaffUser).id, {
          name, email, phone: phone || undefined, is_active: isActive, roles: pickedRoles,
          ...(password ? { password } : {}),
        });
        toast.success('Account updated.');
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
      title={isNew ? 'New staff account' : 'Edit staff account'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy}>{isNew ? 'Create account' : 'Save changes'}</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Full name" required error={errors.name?.[0]}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Dana Whitfield" />
        </FormField>
        <FormField label="Email" required error={errors.email?.[0]}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@luxora.test" />
        </FormField>
        <FormField label="Phone" error={errors.phone?.[0]}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 0100" />
        </FormField>
        <FormField
          label={isNew ? 'Password' : 'New password (optional)'}
          required={isNew}
          error={errors.password?.[0]}
          hint={isNew ? 'Minimum 8 characters.' : 'Leave blank to keep the current password.'}
        >
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </FormField>
      </div>

      <div className="mt-4">
        <CheckboxField label="Account is active" checked={isActive} onChange={setIsActive} />
      </div>

      <div className="mt-4">
        <p className="lx-label">Roles</p>
        <div className="flex flex-wrap gap-2">
          {roles.map((r) => (
            <CheckboxField key={r.id} label={humanizeKey(r.name)} checked={pickedRoles.includes(r.name)} onChange={() => toggleRole(r.name)} />
          ))}
        </div>
        {pickedRoles.length === 0 && <p className="mt-1.5 text-xs text-danger-500">Assign at least one role.</p>}
      </div>
    </Modal>
  );
}

/* ------------------------------ Roles ---------------------------------- */

function RolesTab() {
  const toast = useToast();
  const canManage = can(useAuth().user, 'roles.manage');

  const [roles, setRoles] = useState<Role[]>([]);
  const [groups, setGroups] = useState<Record<string, { name: string; granted: boolean }[]>>({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, g] = await Promise.all([roleList(), permissionGroups()]);
      setRoles(r);
      setGroups(g);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to load roles');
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {loading && Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="lx-panel h-36 animate-pulse" />
        ))}
        {!loading && roles.map((role) => (
          <div key={role.id} className="lx-panel flex flex-col gap-2.5 p-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-raised text-primary-700 dark:text-accent-300">
                  <ShieldCheck size={16} />
                </span>
                <div>
                  <p className="text-sm font-bold text-ink">{humanizeKey(role.name)}</p>
                  <p className="text-[11px] text-subtle">{role.users_count ?? 0} member(s) · {role.permissions_count ?? 0} permissions</p>
                </div>
              </div>
            </div>
            <p className="line-clamp-3 flex-1 text-[11px] leading-relaxed text-subtle">
              {role.permissions.slice(0, 8).map((p) => humanizeKey(p.replace('.', ': '))).join(' · ') || 'No permissions granted'}
            </p>
            <div className="flex justify-end gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => setEditing(role)}>{canManage ? 'Edit' : 'View'}</Button>
              <Button
                variant="danger"
                size="sm"
                disabled={!canManage || role.name === 'Super Admin' || (role.users_count ?? 0) > 0}
                title={role.name === 'Super Admin' ? 'Protected role' : (role.users_count ?? 0) > 0 ? 'Role still assigned to users' : 'Delete role'}
                onClick={() => setDeleting(role)}
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>

      {canManage && (
        <div className="mt-4">
          <Button onClick={() => setEditing('new')}>
            <Plus size={15} /> New role
          </Button>
        </div>
      )}

      {editing && (
        <RoleFormModal target={editing} groups={groups} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete role"
        message={`Delete the role ${deleting ? humanizeKey(deleting.name) : ''}? Users must be reassigned first.`}
        danger
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusy(true);
          try {
            await roleDelete(deleting.id);
            toast.success('Role deleted.');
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

function RoleFormModal({
  target,
  groups,
  onClose,
  onSaved,
}: {
  target: Role | 'new';
  groups: Record<string, { name: string; granted: boolean }[]>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isNew = target === 'new';
  const [name, setName] = useState(isNew ? '' : (target as Role).name);
  const [picked, setPicked] = useState<string[]>(isNew ? [] : (target as Role).permissions);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const toggle = (p: string) => setPicked((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      if (isNew) {
        await roleCreate({ name, permissions: picked });
        toast.success('Role created.');
      } else {
        await roleUpdate((target as Role).id, { name, permissions: picked });
        toast.success('Role updated.');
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
      wide
      title={isNew ? 'New role' : `Edit role · ${humanizeKey((target as Role).name)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy}>{isNew ? 'Create role' : 'Save role'}</Button>
        </>
      }
    >
      <FormField label="Role name" required error={errors.name?.[0]}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Concierge" />
      </FormField>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {Object.entries(groups).map(([module, perms]) => (
          <div key={module} className="rounded-xl border border-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-bold text-muted">{module}</p>
              <button
                type="button"
                className="text-[10px] font-semibold text-accent-600 hover:underline dark:text-accent-300"
                onClick={() =>
                  setPicked((prev) => {
                    const all = perms.every((p) => prev.includes(p.name));
                    return all
                      ? prev.filter((p) => !perms.some((x) => x.name === p))
                      : [...new Set([...prev, ...perms.map((p) => p.name)])];
                  })
                }
              >
                {perms.every((p) => picked.includes(p.name)) ? 'Clear module' : 'Select all'}
              </button>
            </div>
            <div className="space-y-1">
              {perms.map((p) => (
                <label key={p.name} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs transition-colors hover:bg-raised">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-accent-500" checked={picked.includes(p.name)} onChange={() => toggle(p.name)} />
                  <span className="font-mono text-[11px] text-ink">{p.name}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-subtle">
        <UserRound size={12} /> Backend middleware enforces every permission; the UI simply mirrors it.
      </p>
      {errors['permissions'] && <p className="mt-1 text-xs text-danger-500">{errors['permissions'][0]}</p>}
    </Modal>
  );
}

/* --------------------------- Activity log page --------------------------- */

export function ActivityLogPage() {
  const toast = useToast();
  const [rows, setRows] = useState<ActivityEntry[]>([]);
  const [data, setData] = useState<Paginated<ActivityEntry> | null>(null);
  const [page, setPage] = useState(1);
  const [event, setEvent] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await activityLogs({ page, per_page: 15, event: event || undefined });
      setData(res);
      setRows(res.data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to load activity');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, event]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: Column<ActivityEntry>[] = [
    { key: 'when', header: 'When', sortValue: (r) => r.created_at, render: (r) => formatDate(r.created_at, true) },
    {
      key: 'user',
      header: 'User',
      render: (r) => r.user ? `${r.user.name}` : 'System',
    },
    {
      key: 'event',
      header: 'Event',
      render: (r) => <Badge tone="info">{humanizeKey(r.event)}</Badge>,
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (r) => (r.subject ? `${r.subject.type.replace('App\\Models\\', '')} #${r.subject.id}` : '—'),
    },
    { key: 'ip', header: 'IP', render: (r) => r.ip_address ?? '—' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <PageHeader
        title="Activity Log"
        description="Every sign-in and staff action."
      />
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        rowKey={(r) => r.id}
        page={data}
        onPageChange={setPage}
        emptyTitle="No activity recorded"
        toolbar={
          <select className="lx-input h-10 w-56" value={event} onChange={(e) => { setPage(1); setEvent(e.target.value); }}>
            <option value="">All events</option>
            <option value="auth.">Sign-ins & sign-outs</option>
            <option value="staff.">Staff changes</option>
            <option value="roles.">Role changes</option>
          </select>
        }
      />
    </div>
  );
}
