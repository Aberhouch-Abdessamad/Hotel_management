import api from './client';
import type { Paginated } from '../types/common';

/** Mirrors App\Support\RoomStatus — the backend rejects any drift. */
export type RoomStatusValue =
  | 'available'
  | 'reserved'
  | 'occupied'
  | 'needs_cleaning'
  | 'cleaning'
  | 'maintenance';

export interface Amenity {
  id: number;
  name: string;
  icon: string | null;
}

export interface RoomPhoto {
  id: number;
  url: string;
  caption: string | null;
  sort_order: number;
}

export interface RoomType {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  base_occupancy: number;
  max_occupancy: number;
  base_price: number;
  size_sqm: number | null;
  bed_configuration: string | null;
  color_hex: string;
  is_active: boolean;
  amenities: Amenity[] | { missing: true };
  photos: RoomPhoto[] | { missing: true };
  rooms_count?: number;
}

export interface Room {
  id: number;
  number: string;
  floor: number;
  status: RoomStatusValue;
  status_note: string | null;
  status_changed_at: string | null;
  last_cleaned_at: string | null;
  description: string | null;
  is_active: boolean;
  room_type: RoomType;
}

/* ----------------------------- Room types ----------------------------- */

export async function roomTypeList(): Promise<RoomType[]> {
  const res = await api.get<never, { data: RoomType[] }>('/v1/room-types');
  return res.data;
}

export async function roomTypeCreate(payload: RoomTypePayload): Promise<RoomType> {
  const res = await api.post<never, { data: RoomType }>('/v1/room-types', payload);
  return res.data;
}

export async function roomTypeUpdate(id: number, payload: RoomTypePayload): Promise<RoomType> {
  const res = await api.put<never, { data: RoomType }>(`/v1/room-types/${id}`, payload);
  return res.data;
}

export async function roomTypeDelete(id: number): Promise<void> {
  await api.delete(`/v1/room-types/${id}`);
}

export interface RoomTypePayload {
  name: string;
  description?: string;
  base_occupancy: number;
  max_occupancy: number;
  base_price: number;
  size_sqm?: number | null;
  bed_configuration?: string | null;
  color_hex: string;
  is_active: boolean;
  amenities: number[];
}

export async function roomTypeUploadPhoto(id: number, file: File, caption?: string): Promise<RoomPhoto> {
  const form = new FormData();
  form.append('photo', file);
  if (caption) form.append('caption', caption);
  const res = await api.post<never, { data: RoomPhoto }>(`/v1/room-types/${id}/photos`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function roomTypeDeletePhoto(typeId: number, photoId: number): Promise<void> {
  await api.delete(`/v1/room-types/${typeId}/photos/${photoId}`);
}

/* ------------------------------ Amenities ------------------------------ */

export async function amenityList(): Promise<Amenity[]> {
  const res = await api.get<never, { data: Amenity[] }>('/v1/amenities');
  return res.data;
}

export async function amenityCreate(payload: { name: string; icon?: string }): Promise<Amenity> {
  const res = await api.post<never, { data: Amenity }>('/v1/amenities', payload);
  return res.data;
}

export async function amenityDelete(id: number): Promise<void> {
  await api.delete(`/v1/amenities/${id}`);
}

/* -------------------------------- Rooms -------------------------------- */

export async function roomList(params: {
  search?: string;
  status?: string;
  room_type_id?: number;
  floor?: number;
  active_only?: boolean;
  page?: number;
  per_page?: number;
}): Promise<Paginated<Room>> {
  return api.get<never, Paginated<Room>>('/v1/rooms', { params });
}

export async function roomCreate(payload: {
  room_type_id: number;
  number: string;
  floor: number;
  status?: RoomStatusValue;
  status_note?: string;
  description?: string;
  is_active: boolean;
}): Promise<Room> {
  const res = await api.post<never, { data: Room }>('/v1/rooms', payload);
  return res.data;
}

export async function roomUpdate(id: number, payload: {
  room_type_id: number;
  number: string;
  floor: number;
  description?: string;
  is_active: boolean;
}): Promise<Room> {
  const res = await api.put<never, { data: Room }>(`/v1/rooms/${id}`, payload);
  return res.data;
}

export async function roomDelete(id: number): Promise<void> {
  await api.delete(`/v1/rooms/${id}`);
}

export async function roomTransitionStatus(
  id: number,
  status: RoomStatusValue,
  note?: string,
): Promise<Room> {
  const res = await api.put<never, { data: Room }>(`/v1/rooms/${id}/status`, {
    status,
    note: note || undefined,
  });
  return res.data;
}
