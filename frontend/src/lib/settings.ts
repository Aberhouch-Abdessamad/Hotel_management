import { useEffect, useState } from 'react';
import { settingsFetch, type HotelSettings } from '../api/insights';

let cache: HotelSettings | null = null;
let pending: Promise<HotelSettings> | null = null;

/** Property settings (currency, tax, times) shared app-wide; fetched once. */
export function useHotelSettings(): HotelSettings | null {
  const [settings, setSettings] = useState<HotelSettings | null>(cache);
  useEffect(() => {
    if (cache) return;
    pending ??= settingsFetch();
    pending.then((s) => { cache = s; setSettings(s); }).catch(() => { pending = null; });
  }, []);
  return settings;
}

export function invalidateSettings(next?: HotelSettings): void {
  cache = next ?? null;
  pending = null;
}

export function currentCurrency(): string {
  return cache?.currency ?? 'USD';
}
