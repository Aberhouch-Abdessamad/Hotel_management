import api from './client';

export async function apiLogin(email: string, password: string) {
  const res = await api.post< never, { data: { token: string; user: import('../types/auth').AuthUser } }>(
    '/auth/login',
    { email, password, device_name: 'LUXORA Web' },
  );
  return res.data;
}

export async function apiLogout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } catch {
    // Token is discarded locally regardless; server-side revocation is
    // best-effort so a network error must not block logout.
  }
}

export async function apiMe() {
  const res = await api.get<never, { data: import('../types/auth').AuthUser }>('/auth/me');
  return res.data;
}
