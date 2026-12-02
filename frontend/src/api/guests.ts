import api from './client';
import type { Paginated } from '../types/common';

export type GuestNoteCategory = 'preference' | 'special_request' | 'complaint' | 'note';

export interface GuestNote {
  id: number;
  category: GuestNoteCategory;
  content: string;
  created_by: { id: number; name: string } | { missing: true } | null;
  created_at: string;
}

export interface Guest {
  id: number;
  full_name: string;
  email: string | null;
  phone: string | null;
  id_type: 'passport' | 'national_id' | 'drivers_license' | 'other' | null;
  id_number: string | null;
  nationality: string | null;
  date_of_birth: string | null;
  reservations_count?: number;
  notes_list: GuestNote[] | { missing: true };
  created_at: string;
}

export interface GuestStay {
  id: number;
  reference: string;
  status: string;
  check_in: string;
  check_out: string;
  room_number: string;
  total_amount: number;
}

/** Guest 360°: profile + notes + stay history + lifetime money. */
export interface GuestProfile {
  guest: Guest;
  stays: GuestStay[];
  lifetime_spend: number;
  lifetime_billed: number;
}

/* -------------------------------- Guests ------------------------------- */

export async function guestList(params: {
  search?: string;
  nationality?: string;
  page?: number;
  per_page?: number;
}): Promise<Paginated<Guest>> {
  return api.get<never, Paginated<Guest>>('/v1/guests', { params });
}

export async function guestShow(id: number): Promise<Guest> {
  const res = await api.get<never, { data: Guest }>(`/v1/guests/${id}`);
  return res.data;
}

export async function guestCreate(payload: {
  full_name: string;
  email?: string;
  phone?: string;
  id_type?: string;
  id_number?: string;
  nationality?: string;
  date_of_birth?: string;
  initial_preference?: string;
}): Promise<Guest> {
  const res = await api.post<never, { data: Guest }>('/v1/guests', payload);
  return res.data;
}

export async function guestUpdate(id: number, payload: {
  full_name: string;
  email?: string;
  phone?: string;
  id_type?: string;
  id_number?: string;
  nationality?: string;
  date_of_birth?: string;
}): Promise<Guest> {
  const res = await api.put<never, { data: Guest }>(`/v1/guests/${id}`, payload);
  return res.data;
}

export async function guestDelete(id: number): Promise<void> {
  await api.delete(`/v1/guests/${id}`);
}

export async function guestProfile(id: number): Promise<GuestProfile> {
  const res = await api.get<never, { data: GuestProfile }>(`/v1/guests/${id}/profile`);
  return res.data;
}

export async function guestAddNote(
  id: number,
  payload: { category: GuestNoteCategory; content: string },
): Promise<Guest> {
  const res = await api.post<never, { data: Guest }>(`/v1/guests/${id}/notes`, payload);
  return res.data;
}

export async function guestDeleteNote(guestId: number, noteId: number): Promise<Guest> {
  const res = await api.delete<never, { data: Guest }>(`/v1/guests/${guestId}/notes/${noteId}`);
  return res.data;
}

/* ------------------------------ Shared enums --------------------------- */

export const GUEST_NOTE_CATEGORY_LABEL: Record<GuestNoteCategory, string> = {
  preference: 'Preference',
  special_request: 'Special request',
  complaint: 'Complaint',
  note: 'Note',
};

export const ID_TYPES: { value: string; label: string }[] = [
  { value: 'passport', label: 'Passport' },
  { value: 'national_id', label: 'National ID' },
  { value: 'drivers_license', label: "Driver's license" },
  { value: 'other', label: 'Other' },
];
