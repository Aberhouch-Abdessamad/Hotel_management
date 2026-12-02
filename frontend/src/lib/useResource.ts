import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../types/common';

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Request failed');

/**
 * Data loader shared by every operational page.
 *
 * `loading` is derived (the settled request key differs from the current
 * one), so no state is set synchronously inside effects. `refresh`
 * refetches silently (no skeleton flash) for realtime updates; `reload`
 * restarts the request with a loading state.
 */
export function useResource<T>(loader: () => Promise<T>, deps: unknown[]) {
  const loaderRef = useRef(loader);
  useEffect(() => { loaderRef.current = loader; });

  const [nonce, setNonce] = useState(0);
  const key = `${JSON.stringify(deps)}#${nonce}`;
  const keyRef = useRef(key);
  useEffect(() => { keyRef.current = key; });

  const [state, setState] = useState<{ key: string | null; data: T | null; error: string | null }>({ key: null, data: null, error: null });

  useEffect(() => {
    let active = true;
    loaderRef.current().then(
      (data) => { if (active) setState({ key, data, error: null }); },
      (e) => { if (active) setState((s) => ({ key, data: s.data, error: message(e) })); },
    );
    return () => { active = false; };
  }, [key]);

  const refresh = useCallback(async () => {
    const k = keyRef.current;
    try {
      const data = await loaderRef.current();
      if (k === keyRef.current) setState({ key: k, data, error: null });
    } catch (e) {
      if (k === keyRef.current) setState((s) => ({ ...s, error: message(e) }));
    }
  }, []);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((data: T) => setState((s) => ({ ...s, data })), []);

  return {
    data: state.data,
    setData,
    loading: state.key !== key,
    error: state.key === key ? state.error : null,
    refresh,
    reload,
  };
}

/** One key per user intent (open a form → one key), so double clicks replay instead of duplicating. */
export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function errorText(e: unknown, fallback = 'Something went wrong'): string {
  if (e instanceof ApiError) {
    const first = e.errors ? Object.values(e.errors).flat()[0] : null;
    return first ?? e.message ?? fallback;
  }
  return fallback;
}

export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]]));
}
