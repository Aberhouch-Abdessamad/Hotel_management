import api from './client';
import type { Paginated } from '../types/common';

/* ----------------------------- Housekeeping ---------------------------- */

export type HkStatus = 'pending' | 'assigned' | 'in_progress' | 'completed' | 'inspected';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';

export interface HousekeepingTask {
  id: number;
  type: 'checkout_clean' | 'stayover' | 'deep_clean' | 'turndown';
  priority: Priority;
  status: HkStatus;
  requires_inspection: boolean;
  scheduled_for: string;
  room: { id: number; number: string; floor: number; status: string; room_type: string | null };
  reservation_reference?: string | null;
  assignee: { id: number; name: string } | null;
  inspector?: string | null;
  inspection_failures: number;
  notes: string | null;
  assigned_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  inspected_at: string | null;
  duration_minutes: number | null;
  created_at: string;
}

export interface StaffMember { id: number; name: string; open_tasks: number }

export const hkTasks = (params: Record<string, unknown>) => api.get<never, Paginated<HousekeepingTask>>('/v1/housekeeping/tasks', { params });
export const hkCreate = async (payload: { room_id: number; type: string; priority?: Priority; scheduled_for?: string; requires_inspection?: boolean; assigned_to?: number; notes?: string }) =>
  (await api.post<never, { data: HousekeepingTask }>('/v1/housekeeping/tasks', payload)).data;
export const hkAssign = async (id: number, assigned_to: number) => (await api.post<never, { data: HousekeepingTask }>(`/v1/housekeeping/tasks/${id}/assign`, { assigned_to })).data;
export const hkStart = async (id: number) => (await api.post<never, { data: HousekeepingTask }>(`/v1/housekeeping/tasks/${id}/start`)).data;
export const hkComplete = async (id: number, notes?: string) => (await api.post<never, { data: HousekeepingTask }>(`/v1/housekeeping/tasks/${id}/complete`, { notes })).data;
export const hkInspect = async (id: number, passed: boolean, notes?: string) => (await api.post<never, { data: HousekeepingTask }>(`/v1/housekeeping/tasks/${id}/inspect`, { passed, notes })).data;
export const hkReportIssue = async (id: number, payload: { title: string; description?: string; category: string; priority: Priority; blocks_room: boolean }) =>
  (await api.post<never, { data: MaintenanceRequest }>(`/v1/housekeeping/tasks/${id}/report-issue`, payload)).data;
export const hkStaff = async () => (await api.get<never, { data: StaffMember[] }>('/v1/housekeeping/staff')).data;

/* ------------------------------ Maintenance ---------------------------- */

export type MtStatus = 'open' | 'assigned' | 'in_progress' | 'completed' | 'verified' | 'cancelled';

export interface MaintenanceRequest {
  id: number;
  reference: string;
  title: string;
  description: string | null;
  category: string;
  priority: Priority;
  status: MtStatus;
  blocks_room: boolean;
  location: string | null;
  room: { id: number; number: string; floor: number; status: string } | null;
  reporter?: string | null;
  assignee: { id: number; name: string } | null;
  verifier?: string | null;
  resolution_notes: string | null;
  parts_cost: number;
  labor_cost: number;
  total_cost: number;
  assigned_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  verified_at: string | null;
  created_at: string;
}

export const mtList = (params: Record<string, unknown>) => api.get<never, Paginated<MaintenanceRequest>>('/v1/maintenance', { params });
export const mtCreate = async (payload: Record<string, unknown>) => (await api.post<never, { data: MaintenanceRequest }>('/v1/maintenance', payload)).data;
export const mtAssign = async (id: number, assigned_to: number) => (await api.post<never, { data: MaintenanceRequest }>(`/v1/maintenance/${id}/assign`, { assigned_to })).data;
export const mtStart = async (id: number) => (await api.post<never, { data: MaintenanceRequest }>(`/v1/maintenance/${id}/start`)).data;
export const mtComplete = async (id: number, payload: { resolution_notes: string; parts_cost?: number; labor_cost?: number }) =>
  (await api.post<never, { data: MaintenanceRequest }>(`/v1/maintenance/${id}/complete`, payload)).data;
export const mtVerify = async (id: number, approved: boolean, notes?: string) => (await api.post<never, { data: MaintenanceRequest }>(`/v1/maintenance/${id}/verify`, { approved, notes })).data;
export const mtCancel = async (id: number, reason: string) => (await api.post<never, { data: MaintenanceRequest }>(`/v1/maintenance/${id}/cancel`, { reason })).data;
export const mtTechnicians = async () => (await api.get<never, { data: StaffMember[] }>('/v1/maintenance/technicians')).data;

export const MT_CATEGORIES = ['plumbing', 'electrical', 'hvac', 'furniture', 'appliance', 'general'] as const;
export const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];

/* -------------------------------- Services ----------------------------- */

export type ServiceCategory = 'restaurant' | 'room_service' | 'laundry' | 'spa' | 'transportation' | 'other';

export interface HotelService {
  id: number;
  name: string;
  category: ServiceCategory;
  description: string | null;
  price: number;
  unit: string;
  is_active: boolean;
  orders_count?: number;
}

export interface ServiceOrder {
  id: number;
  reservation_id: number;
  reservation_reference?: string;
  guest?: string;
  service?: { id: number; name: string; category: ServiceCategory };
  room_number?: string | null;
  quantity: number;
  unit_price: number;
  total: number;
  status: 'ordered' | 'delivered' | 'cancelled';
  notes: string | null;
  ordered_by?: string | null;
  delivered_at: string | null;
  created_at: string;
}

export const serviceList = async (params: { active_only?: boolean; category?: string } = {}) =>
  (await api.get<never, { data: HotelService[] }>('/v1/services', { params })).data;
export const serviceCreate = async (payload: Partial<HotelService>) => (await api.post<never, { data: HotelService }>('/v1/services', payload)).data;
export const serviceUpdate = async (id: number, payload: Partial<HotelService>) => (await api.put<never, { data: HotelService }>(`/v1/services/${id}`, payload)).data;
export const serviceDelete = async (id: number) => { await api.delete(`/v1/services/${id}`); };
export const orderList = (params: Record<string, unknown>) => api.get<never, Paginated<ServiceOrder>>('/v1/services/orders', { params });
export const orderCreate = async (payload: { reservation_id: number; service_id: number; quantity: number; room_id?: number; notes?: string }) =>
  (await api.post<never, { data: ServiceOrder }>('/v1/services/orders', payload)).data;
export const orderDeliver = async (id: number) => (await api.post<never, { data: ServiceOrder }>(`/v1/services/orders/${id}/deliver`)).data;
export const orderCancel = async (id: number, reason: string) => (await api.post<never, { data: ServiceOrder }>(`/v1/services/orders/${id}/cancel`, { reason })).data;

export const SERVICE_CATEGORIES: { value: ServiceCategory; label: string }[] = [
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'room_service', label: 'Room service' },
  { value: 'laundry', label: 'Laundry' },
  { value: 'spa', label: 'Spa' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'other', label: 'Other' },
];
