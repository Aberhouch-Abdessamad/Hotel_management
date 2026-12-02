import api from './client';
import type { Paginated } from '../types/common';

export interface StaffUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  roles: string[];
  last_login_at: string | null;
}

export interface Role {
  id: number;
  name: string;
  permissions: string[];
  permissions_count?: number;
  users_count?: number;
}

export interface ActivityEntry {
  id: number;
  user: { id: number; name: string; email: string } | null;
  event: string;
  subject: { type: string; id: number } | null;
  properties: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export async function staffListUsers(params: {
  search?: string;
  role?: string;
  is_active?: string;
  page?: number;
  per_page?: number;
}): Promise<Paginated<StaffUser>> {
  const res = await api.get<never, Paginated<StaffUser>>('/v1/users', { params });
  return res;
}

export async function staffCreateUser(payload: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  is_active: boolean;
  roles: string[];
}): Promise<StaffUser> {
  const res = await api.post<never, { data: StaffUser }>('/v1/users', payload);
  return res.data;
}

export async function staffUpdateUser(id: number, payload: {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  is_active: boolean;
  roles: string[];
}): Promise<StaffUser> {
  const res = await api.put<never, { data: StaffUser }>(`/v1/users/${id}`, payload);
  return res.data;
}

export async function staffDeleteUser(id: number): Promise<void> {
  await api.delete(`/v1/users/${id}`);
}

export async function roleList(): Promise<Role[]> {
  const res = await api.get<never, { data: Role[] }>('/v1/roles');
  return res.data;
}

export async function roleCreate(payload: { name: string; permissions: string[] }): Promise<Role> {
  const res = await api.post<never, { data: Role }>('/v1/roles', payload);
  return res.data;
}

export async function roleUpdate(id: number, payload: { name: string; permissions: string[] }): Promise<Role> {
  const res = await api.put<never, { data: Role }>(`/v1/roles/${id}`, payload);
  return res.data;
}

export async function roleDelete(id: number): Promise<void> {
  await api.delete(`/v1/roles/${id}`);
}

/** Grouped permission catalogue: { Module: [{name, granted}] } */
export async function permissionGroups(): Promise<Record<string, { name: string; granted: boolean }[]>> {
  const res = await api.get<never, { data: Record<string, { name: string; granted: boolean }[]> }>('/v1/permissions');
  return res.data;
}

export async function activityLogs(params: {
  user_id?: number;
  event?: string;
  from?: string;
  to?: string;
  page?: number;
  per_page?: number;
}): Promise<Paginated<ActivityEntry>> {
  const res = await api.get<never, Paginated<ActivityEntry>>('/v1/activity-logs', { params });
  return res;
}
