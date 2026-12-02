import api from './client';
import type { Paginated } from '../types/common';

export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';
export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'mobile' | 'other';

export interface Payment {
  id: number;
  reservation_id: number | null;
  invoice_id: number | null;
  type: 'deposit' | 'payment' | 'refund';
  method: PaymentMethod;
  amount: number;
  signed_amount: number;
  reference: string | null;
  refunds_payment_id: number | null;
  notes: string | null;
  received_by?: string | null;
  reservation_reference?: string | null;
  paid_at: string;
}

export interface InvoiceItem {
  id: number;
  type: 'accommodation' | 'service' | 'fee' | 'adjustment';
  description: string;
  service_date: string | null;
  quantity: number;
  unit_price: number;
  amount: number;
  service_order_id: number | null;
}

export interface AuditEntry {
  id: number;
  entity: string;
  entity_id: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  user?: string | null;
  created_at: string;
}

export interface Invoice {
  id: number;
  number: string;
  status: InvoiceStatus;
  reservation?: { id: number; reference: string; status: string; check_in_date: string; check_out_date: string } | null;
  guest?: { id: number; full_name: string; email: string | null };
  subtotal: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  issued_at: string | null;
  due_date: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  notes: string | null;
  items?: InvoiceItem[];
  payments?: Payment[];
  audit?: AuditEntry[];
  created_at: string;
}

const idem = (key?: string) => (key ? { headers: { 'Idempotency-Key': key } } : undefined);

export const invoiceList = (params: Record<string, unknown>) =>
  api.get<never, Paginated<Invoice> & { totals?: { outstanding: number; overdue: number; in_house: number } }>('/v1/billing/invoices', { params });

export const invoiceShow = async (id: number) => (await api.get<never, { data: Invoice }>(`/v1/billing/invoices/${id}`)).data;
export const invoiceIssue = async (id: number, due_days?: number) => (await api.post<never, { data: Invoice }>(`/v1/billing/invoices/${id}/issue`, { due_days })).data;
export const invoiceCancel = async (id: number, reason: string) => (await api.post<never, { data: Invoice }>(`/v1/billing/invoices/${id}/cancel`, { reason })).data;
export const invoiceAddLine = async (id: number, payload: { type: 'fee' | 'adjustment'; description: string; quantity?: number; unit_price: number; reason: string }) =>
  (await api.post<never, { data: Invoice }>(`/v1/billing/invoices/${id}/items`, payload)).data;
export const invoiceRemoveLine = async (id: number, itemId: number, reason: string) =>
  (await api.post<never, { data: Invoice }>(`/v1/billing/invoices/${id}/items/${itemId}/remove`, { reason })).data;
export const invoicePay = async (id: number, payload: { amount: number; method: PaymentMethod; reference?: string; notes?: string }, key?: string) =>
  (await api.post<never, { data: Payment }>(`/v1/billing/invoices/${id}/payments`, payload, idem(key))).data;
export const paymentList = (params: Record<string, unknown>) => api.get<never, Paginated<Payment>>('/v1/billing/payments', { params });
export const paymentRefund = async (id: number, payload: { amount: number; reason: string; method?: PaymentMethod; reference?: string }, key?: string) =>
  (await api.post<never, { data: Payment }>(`/v1/billing/payments/${id}/refund`, payload, idem(key))).data;

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'mobile', label: 'Mobile wallet' },
  { value: 'other', label: 'Other' },
];
