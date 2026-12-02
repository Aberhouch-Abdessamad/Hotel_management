import api from './client';
import type { Paginated } from '../types/common';
import type { Invoice, Payment } from './billing';

export type ReservationStatus = 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
export type ReservationSource = 'direct' | 'phone' | 'walk_in' | 'website' | 'ota' | 'corporate';

export interface NightRate { date: string; rate: number; rules: string[] }

export interface ReservationRoomLine {
  id: number;
  room_id: number;
  room_number: string;
  floor: number;
  room_status: string;
  room_type_id: number;
  room_type: string;
  color_hex: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  nightly_rates: NightRate[] | null;
  subtotal: number | null;
  is_blocking: boolean;
}

export interface ReservationMoney {
  subtotal: number;
  discount_code?: string | null;
  discount_type: string | null;
  discount_value: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  deposit_required: number;
  paid: number | null;
  balance: number | null;
}

export interface Reservation {
  id: number;
  reference: string;
  status: ReservationStatus;
  status_label: string;
  source: ReservationSource;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  adults: number;
  children: number;
  special_requests: string | null;
  guest?: { id: number; full_name: string; email: string | null; phone: string | null; nationality: string | null; id_type: string | null; id_number: string | null };
  rooms?: ReservationRoomLine[];
  money: ReservationMoney | null;
  invoice?: { id: number; number: string; status: string; total_amount: number; balance_due: number } | null;
  payments?: Payment[];
  history?: { id: number; from: string | null; to: string; note: string | null; user: string | null; at: string }[];
  created_by?: string | null;
  confirmed_at: string | null;
  checked_in_at: string | null;
  checked_out_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  allowed_transitions: ReservationStatus[];
  created_at: string;
}

export interface AvailabilityRow {
  room_type: { id: number; name: string; base_price: number; max_occupancy: number; color_hex: string; bed_configuration: string | null };
  fits_party: boolean;
  available_count: number;
  rooms: { id: number; number: string; floor: number; status: string }[];
  nightly_rates: { date: string; base: number; rate: number; occupancy: number; rules: { id: number; name: string; type: string; adjustment: string }[] }[];
  stay_subtotal: number;
  average_rate: number;
}

export interface Quote {
  check_in: string;
  check_out: string;
  nights: number;
  rooms: { room_id: number; room_number: string; room_type: string; nights: number; subtotal: number; nightly_rates: AvailabilityRow['nightly_rates'] }[];
  subtotal: number;
  discount: { id: number; code: string; name: string } | null;
  discount_type: string | null;
  discount_value: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  deposit_required: number;
  currency: string;
}

export interface ReservationPayload {
  guest_id?: number;
  guest?: { full_name: string; email?: string; phone?: string; nationality?: string; id_type?: string; id_number?: string };
  check_in: string;
  check_out: string;
  room_ids: number[];
  adults: number;
  children?: number;
  source?: ReservationSource;
  special_requests?: string;
  discount_code?: string;
  manual_discount?: { type: 'percent' | 'fixed'; value: number };
  confirm?: boolean;
  deposit?: { amount: number; method: string; reference?: string };
}

export interface TimelineData {
  from: string;
  to: string;
  rooms: { id: number; number: string; floor: number; status: string; room_type: { id: number; name: string; color_hex: string; max_occupancy: number } }[];
  blocks: { id: number; reservation_id: number; reference: string; guest: string | null; status: ReservationStatus; room_id: number; check_in_date: string; check_out_date: string; nights: number; adults: number; children: number; movable: boolean }[];
}

const idem = (key?: string) => (key ? { headers: { 'Idempotency-Key': key } } : undefined);

export const reservationList = (params: Record<string, unknown>) =>
  api.get<never, Paginated<Reservation>>('/v1/reservations', { params });

export const reservationShow = async (id: number) =>
  (await api.get<never, { data: Reservation }>(`/v1/reservations/${id}`)).data;

export const reservationCreate = async (payload: ReservationPayload, key?: string) =>
  (await api.post<never, { data: Reservation }>('/v1/reservations', payload, idem(key))).data;

export const reservationUpdate = async (id: number, payload: Partial<ReservationPayload> & { reason?: string }) =>
  (await api.put<never, { data: Reservation }>(`/v1/reservations/${id}`, payload)).data;

export const reservationMove = async (id: number, payload: { reservation_room_id: number; room_id: number; check_in?: string }) =>
  (await api.post<never, { data: Reservation }>(`/v1/reservations/${id}/move`, payload)).data;

export const reservationConfirm = async (id: number) =>
  (await api.post<never, { data: Reservation }>(`/v1/reservations/${id}/confirm`)).data;

export const reservationCancel = async (id: number, reason: string) =>
  (await api.post<never, { data: Reservation }>(`/v1/reservations/${id}/cancel`, { reason })).data;

export const reservationNoShow = async (id: number) =>
  (await api.post<never, { data: Reservation }>(`/v1/reservations/${id}/no-show`)).data;

export const reservationDeposit = async (id: number, payload: { amount: number; method: string; reference?: string }, key?: string) =>
  (await api.post<never, { data: Payment }>(`/v1/reservations/${id}/deposits`, payload, idem(key))).data;

export const reservationFolio = async (id: number) =>
  (await api.get<never, { data: Invoice | null }>(`/v1/reservations/${id}/folio`)).data;

export const availabilitySearch = async (params: { check_in: string; check_out: string; room_type_id?: number; guests?: number; exclude_reservation_id?: number }) =>
  (await api.get<never, { data: AvailabilityRow[] }>('/v1/reservations/availability', { params })).data;

export const reservationQuote = async (payload: { check_in: string; check_out: string; room_ids: number[]; discount_code?: string; manual_discount?: { type: string; value: number } }) =>
  (await api.post<never, { data: Quote }>('/v1/reservations/quote', payload)).data;

export const timelineFetch = async (params: { from: string; days: number; room_type_id?: number; floor?: number; room_status?: string; status?: string }) =>
  (await api.get<never, { data: TimelineData }>('/v1/reservations/timeline', { params })).data;

export const RESERVATION_SOURCES: { value: ReservationSource; label: string }[] = [
  { value: 'direct', label: 'Direct' },
  { value: 'phone', label: 'Phone' },
  { value: 'website', label: 'Website' },
  { value: 'ota', label: 'OTA' },
  { value: 'corporate', label: 'Corporate' },
  { value: 'walk_in', label: 'Walk-in' },
];
