import api from './client';
import type { Reservation, ReservationPayload } from './reservations';
import type { Invoice, PaymentMethod } from './billing';

export interface FrontDeskBoard {
  arrivals: Reservation[];
  in_house: Reservation[];
  departures: Reservation[];
  departed_today: Reservation[];
}

export interface CheckoutPreview {
  invoice: Invoice;
  early_departure: boolean;
  booked_check_out: string;
  charged_check_out: string;
}

export const frontDeskBoard = async () => (await api.get<never, { data: FrontDeskBoard }>('/v1/front-desk/board')).data;

export const checkIn = async (id: number, payload: Record<string, string | undefined>) =>
  (await api.post<never, { data: Reservation }>(`/v1/front-desk/${id}/check-in`, payload)).data;

export const checkoutPreview = async (id: number) =>
  (await api.get<never, { data: CheckoutPreview }>(`/v1/front-desk/${id}/checkout-preview`)).data;

export const checkOut = async (
  id: number,
  payload: { payment?: { amount: number; method: PaymentMethod; reference?: string }; settle_later?: boolean; notes?: string },
  key?: string,
) => (await api.post<never, { data: { reservation: Reservation; invoice: Invoice } }>(`/v1/front-desk/${id}/check-out`, payload, key ? { headers: { 'Idempotency-Key': key } } : undefined)).data;

export const walkIn = async (payload: Omit<ReservationPayload, 'check_in' | 'source' | 'confirm'> & { guest: NonNullable<ReservationPayload['guest']> }, key?: string) =>
  (await api.post<never, { data: Reservation }>('/v1/front-desk/walk-in', payload, key ? { headers: { 'Idempotency-Key': key } } : undefined)).data;
