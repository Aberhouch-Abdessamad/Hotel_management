import axios, { type AxiosInstance } from 'axios';
import { ApiError, normalizeError } from '../types/common';

export const TOKEN_STORAGE_KEY = 'luxora.token';

const baseURL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  'http://127.0.0.1:8000/api';

export const client: AxiosInstance = axios.create({
  baseURL,
  headers: { Accept: 'application/json' },
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  // Normalize: every resolved call site sees the JSON body (already
  // consistent with how the api modules destructure `res` / `res.data`).
  (res) => res.data,
  async (err) => {
    const status: number | undefined = err?.response?.status;
    const url: string = err?.config?.url ?? '';

    // Session invalidation: clear token and force re-auth (except the
    // login endpoint itself, where 401 is a valid answer).
    if (status === 401 && !url.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
      }
    }
    return Promise.reject(await normalizeError(err));
  },
);

export { client as default, ApiError, normalizeError };
