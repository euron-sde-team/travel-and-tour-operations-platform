/** Fetch wrapper: session cookie, JSON, shared error type. */

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error?.code ?? 'error', data.error?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

export function formatMoney(minor: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);
}

export type Role = 'admin' | 'agency_owner' | 'consultant' | 'operations' | 'guide' | 'finance' | 'traveller';

export interface User {
  id: string;
  org_id: string | null;
  email: string;
  role: Role;
  display_name: string;
}

export interface Package {
  id: string;
  destination_id: string;
  title: string;
  description: string;
  duration_days: number;
  base_price_minor: number;
  currency: string;
  status: 'draft' | 'published' | 'archived';
  inclusions: string[];
  exclusions: string[];
  image_url: string | null;
}

export interface ItineraryDay {
  id: string;
  package_id: string;
  day_number: number;
  title: string;
  activity: string;
  location: string;
  meal_plan: string;
  accommodation: string;
  notes: string;
}

export interface Departure {
  id: string;
  package_id: string;
  departure_date: string;
  return_date: string;
  capacity_seats: number;
  min_group_size: number;
  cutoff_at: string;
  status: 'open' | 'closed' | 'cancelled';
  base_price_minor: number;
  seats_taken: number;
  seats_remaining: number;
}

export interface Quotation {
  id: string;
  package_id: string;
  departure_id: string | null;
  customer_name: string;
  customer_email: string;
  travellers: number;
  adults: number;
  children: number;
  rooms: number;
  addons: { name: string; unit_price_minor: number; quantity: number }[];
  markup_pct: number;
  discount_pct: number;
  tax_pct: number;
  price_snapshot: {
    currency: string;
    travellers: number;
    base_total_minor: number;
    addons_total_minor: number;
    subtotal_minor: number;
    markup_amount_minor: number;
    discount_amount_minor: number;
    tax_amount_minor: number;
    total_minor: number;
    deposit_minor: number;
    balance_minor: number;
  };
  status: 'draft' | 'sent' | 'accepted' | 'expired' | 'converted' | 'rejected';
  valid_until: string | null;
}

export interface Booking {
  id: string;
  reference: string;
  customer_name: string;
  customer_email: string;
  departure_id: string;
  travellers: number;
  adults: number;
  children: number;
  rooms: number;
  price_snapshot: Quotation['price_snapshot'];
  status: 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
  cancellation_policy_snapshot: unknown;
  created_at: string;
}
