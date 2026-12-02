import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import { TOKEN_STORAGE_KEY } from '../api/client';

// Echo's reverb broadcaster expects the Pusher client on window.
(window as unknown as { Pusher: typeof Pusher }).Pusher = Pusher;

const apiBase: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://127.0.0.1:8000/api';

/**
 * Laravel Reverb connection (Echo v2, "reverb" broadcaster).
 * Private channels authorize against POST {API}/broadcasting/auth on the
 * Sanctum token guard (see bootstrap/app.php → withBroadcasting).
 */
export function createEcho(): Echo<'reverb'> {
  return new Echo({
    broadcaster: 'reverb',
    key: (import.meta.env.VITE_REVERB_APP_KEY as string | undefined) ?? 'luxora-ops-key',
    wsHost: (import.meta.env.VITE_REVERB_HOST as string | undefined) ?? 'localhost',
    wsPort: Number((import.meta.env.VITE_REVERB_PORT as string | undefined) ?? 8080),
    wssPort: Number((import.meta.env.VITE_REVERB_PORT as string | undefined) ?? 8080),
    forceTLS: ((import.meta.env.VITE_REVERB_SCHEME as string | undefined) ?? 'http') === 'https',
    enabledTransports: ['ws', 'wss'],
    authEndpoint: `${apiBase}/broadcasting/auth`,
    auth: {
      headers: {
        Authorization: `Bearer ${localStorage.getItem(TOKEN_STORAGE_KEY) ?? ''}`,
        Accept: 'application/json',
      },
    },
  });
}
