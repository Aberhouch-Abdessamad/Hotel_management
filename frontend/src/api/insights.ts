import api from './client';

/* ------------------------------- Dashboard ------------------------------ */

export interface DashboardAlert { level: 'danger' | 'warning' | 'info'; type: string; title: string; message: string; action_url: string }
interface DashRes { id: number; reference: string; guest: string | null; status: string; rooms: { number: string; status: string }[] }

export interface DashboardData {
  generated_at: string;
  hotel: { name: string; currency: string };
  rooms: { total: number; by_status: Record<string, number>; occupancy_rate: number; sellable: number };
  arrivals?: { expected: number; checked_in: number; items: DashRes[] };
  departures?: { expected: number; checked_out: number; items: DashRes[] };
  reservations?: { active: number; pending: number; in_house: number; created_today: number };
  forecast?: { date: string; occupancy: number }[];
  revenue?: { today: number; month_to_date: number; room_revenue_mtd: number; adr_mtd: number; revpar_mtd: number; occupancy_mtd: number; collected_today: number; trend: { date: string; revenue: number }[] };
  payments?: { open_invoices: number; outstanding: number; overdue: number; in_house_balance: number };
  housekeeping?: { pending: number; assigned: number; in_progress: number; awaiting_inspection: number; urgent: number; completed_today: number };
  maintenance?: { open: number; urgent: number; rooms_blocked: number; awaiting_verification: number };
  alerts: DashboardAlert[];
  activity?: { id: number; user: { id: number; name: string } | null; event: string; properties: Record<string, unknown> | null; created_at: string }[];
}

export const dashboardFetch = async () => (await api.get<never, { data: DashboardData }>('/v1/dashboard')).data;

/* -------------------------------- Reports ------------------------------- */

export interface PerformancePoint {
  period: string; room_nights_sold: number; room_nights_available: number; occupancy: number;
  room_revenue: number; adr: number; revpar: number; total_revenue: number; service_revenue: number;
}

export interface ReportOverview {
  range: { from: string; to: string };
  performance: {
    summary: { room_nights_sold: number; room_nights_available: number; occupancy: number; room_revenue: number; adr: number; revpar: number; total_revenue: number; service_revenue: number };
    series: PerformancePoint[];
    room_types: { id: number; name: string; color_hex: string; rooms: number; room_nights_sold: number; occupancy: number; revenue: number; adr: number; revpar: number }[];
  };
  reservations: {
    total: number; cancelled: number; no_show: number; cancellation_rate: number; no_show_rate: number;
    average_lead_time_days: number; average_length_of_stay: number; booked_value: number;
    by_source: { source: string; count: number; value: number }[];
    by_status: { status: string; count: number }[];
    daily: { date: string; created: number; cancelled: number }[];
  };
  payments: { collected: number; refunded: number; net: number; count: number; by_method: { method: string; collected: number; refunded: number; count: number }[] };
  outstanding: { total: number; count: number; aging: Record<'current' | '1_30' | '31_60' | '60_plus', number>; invoices: { id: number; number: string; guest: string | null; status: string; total_amount: number; balance_due: number; due_date: string | null; days_overdue: number }[] };
  maintenance: { total: number; count: number; by_category: { category: string; count: number; cost: number }[] };
}

export const reportOverview = async (params: { from: string; to: string; granularity: 'day' | 'week' | 'month' }) =>
  (await api.get<never, { data: ReportOverview }>('/v1/reports/overview', { params })).data;

/* -------------------------------- Pricing ------------------------------- */

export interface PricingRule {
  id: number; name: string; type: 'seasonal' | 'weekend' | 'special_date' | 'occupancy';
  room_type: { id: number; name: string } | null; room_type_id: number | null;
  start_date: string | null; end_date: string | null; days_of_week: number[] | null; min_occupancy: number | null;
  adjustment_type: 'percent' | 'fixed'; adjustment_value: number; priority: number; is_active: boolean;
}

export interface Discount {
  id: number; code: string; name: string; type: 'percent' | 'fixed'; value: number; min_nights: number;
  valid_from: string | null; valid_to: string | null; max_uses: number | null; times_used: number; is_active: boolean;
}

export interface RateCalendarDay {
  date: string; weekday: string; base_rate: number; suggested_rate: number;
  rules: { id: number; name: string; type: string; adjustment: string }[];
  hotel_occupancy_otb: number; type_rooms_booked: number; type_occupancy_otb: number;
  historical_occupancy: number | null; historical_adr: number | null; historical_sample_nights: number; hint: string | null;
}

export interface HotelSettings {
  hotel_name: string; currency: string; tax_rate: number; deposit_percent: number; invoice_due_days: number;
  check_in_time: string; check_out_time: string; require_inspection: boolean; no_show_grace_days: number;
}

export const pricingRules = async () => (await api.get<never, { data: PricingRule[] }>('/v1/pricing/rules')).data;
export const pricingRuleSave = async (id: number | null, payload: Partial<PricingRule>) =>
  (id ? await api.put<never, { data: PricingRule }>(`/v1/pricing/rules/${id}`, payload) : await api.post<never, { data: PricingRule }>('/v1/pricing/rules', payload)).data;
export const pricingRuleDelete = async (id: number) => { await api.delete(`/v1/pricing/rules/${id}`); };
export const discountList = async () => (await api.get<never, { data: Discount[] }>('/v1/pricing/discounts')).data;
export const discountSave = async (id: number | null, payload: Partial<Discount>) =>
  (id ? await api.put<never, { data: Discount }>(`/v1/pricing/discounts/${id}`, payload) : await api.post<never, { data: Discount }>('/v1/pricing/discounts', payload)).data;
export const discountDelete = async (id: number) => { await api.delete(`/v1/pricing/discounts/${id}`); };
export const rateCalendar = async (params: { room_type_id: number; from?: string; days?: number }) =>
  (await api.get<never, { data: { room_type: { id: number; name: string; base_price: number; rooms: number }; lookback_days: number; days: RateCalendarDay[] } }>('/v1/pricing/calendar', { params })).data;
export const settingsFetch = async () => (await api.get<never, { data: HotelSettings }>('/v1/settings')).data;
export const settingsSave = async (payload: Partial<HotelSettings>) => (await api.put<never, { data: HotelSettings }>('/v1/pricing/settings', payload)).data;
