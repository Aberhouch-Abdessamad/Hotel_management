import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate, useLocation, Navigate } from 'react-router-dom';
import { BedDouble, CircleAlert, ConciergeBell, Eye, EyeOff, Lock, Mail, ReceiptText, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { Button } from '../../components/ui/Button';
import { ApiError } from '../../types/common';

const REMEMBER_KEY = 'luxora.login.email';

function greeting(d: Date): string {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Current time, refreshed every 30 seconds (for the desk clock). */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

export function LoginPage() {
  const { login, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useNow();

  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_KEY) ?? '');
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem(REMEMBER_KEY)));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) {
    return <NavigateToHome />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setAuthError(null);

    try {
      await login(email.trim(), password);
      if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
      else localStorage.removeItem(REMEMBER_KEY);
      const from = (location.state as { from?: string } | null)?.from ?? '/';
      navigate(from, { replace: true });
      toast.success('Welcome back to LUXORA.');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.errors ?? {});
        setAuthError(err.status === 422 ? null : err.message);
        if (err.status === 422) {
          const first = err.errors?.[Object.keys(err.errors)[0]]?.[0];
          setAuthError(first ?? 'The submitted data is invalid.');
        }
      } else {
        setAuthError('Could not reach the server. Check that the API is running.');
      }
    } finally {
      setBusy(false);
    }
  };

  const onPasswordKey = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState('CapsLock'));

  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const shortDate = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="grid min-h-screen bg-page lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* Night arrival: the hotel front, drawn in brass */}
      <aside className="relative hidden overflow-hidden bg-[linear-gradient(180deg,#081322_0%,#0f2036_55%,#172c48_100%)] lg:flex lg:flex-col">
        <Night />

        <div className="relative z-10 flex flex-col px-14 pt-12">
          <Crest />

          <div className="mt-[7vh] max-w-lg">
            <p className="text-[44px] font-semibold leading-[1.08] tracking-tight text-white">
              Welcome to the<br />front of house.
            </p>
            <p className="mt-5 max-w-md text-base leading-relaxed text-primary-200">
              Every arrival, room and folio in one place, ready before the first guest walks through the door.
            </p>
          </div>

          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-primary-200">
            <li className="flex items-center gap-2"><ConciergeBell size={15} className="text-accent-300" />Front desk</li>
            <li className="flex items-center gap-2"><BedDouble size={15} className="text-accent-300" />Rooms</li>
            <li className="flex items-center gap-2"><Sparkles size={15} className="text-accent-300" />Housekeeping</li>
            <li className="flex items-center gap-2"><ReceiptText size={15} className="text-accent-300" />Billing</li>
          </ul>
        </div>

        <Facade />
      </aside>

      {/* Staff entrance */}
      <main className="relative flex min-h-screen flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <div className="lg:hidden"><Crest compact /></div>
          <p className="ml-auto text-right text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{time}</span>
            <span className="mx-2 text-line" aria-hidden>|</span>
            <span className="hidden sm:inline">{date}</span>
            <span className="sm:hidden">{shortDate}</span>
          </p>
        </div>

        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-12">
          <span className="mb-6 block h-px w-12 bg-accent-400" aria-hidden />
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-ink">{greeting(now)}.</h1>
          <p className="mt-2 text-[15px] text-muted">Sign in with your staff account to start your shift.</p>

          <form onSubmit={submit} className="mt-10 flex flex-col gap-6" noValidate>
            <Field id="email" label="Email address" error={errors.email?.[0]} icon={<Mail size={17} />}>
              <input
                id="email"
                type="email"
                autoComplete="username"
                placeholder="you@luxora.test"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={fieldClass(Boolean(errors.email))}
                autoFocus={!email}
                aria-invalid={Boolean(errors.email) || undefined}
                required
              />
            </Field>

            <Field
              id="password"
              label="Password"
              error={errors.password?.[0]}
              icon={<Lock size={17} />}
              hint={capsLock ? <span id="caps-hint" className="font-medium text-warn-700 dark:text-warn-300">Caps Lock is on</span> : null}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="grid h-9 w-9 place-items-center rounded-lg text-subtle transition-colors hover:bg-raised hover:text-ink"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              }
            >
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={onPasswordKey}
                onKeyUp={onPasswordKey}
                className={`${fieldClass(Boolean(errors.password))} pr-12`}
                autoFocus={Boolean(email)}
                aria-invalid={Boolean(errors.password) || undefined}
                aria-describedby={capsLock ? 'caps-hint' : undefined}
                required
              />
            </Field>

            <button
              type="button"
              role="switch"
              aria-checked={remember}
              onClick={() => setRemember((v) => !v)}
              className="group -my-1 flex w-fit items-center gap-3 rounded-lg py-1 text-sm text-muted transition-colors hover:text-ink"
            >
              <span className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${remember ? 'bg-primary-800 dark:bg-primary-500' : 'bg-line'}`}>
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${remember ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
              </span>
              Remember my email on this device
            </button>

            {authError && (
              <div role="alert" className="flex gap-2.5 rounded-xl bg-danger-100 px-4 py-3 text-sm text-danger-700 dark:bg-danger-500/10 dark:text-danger-300">
                <CircleAlert size={17} className="mt-px shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <Button type="submit" size="lg" loading={busy} className="h-12 w-full rounded-xl text-[15px] font-semibold">
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <div className="mt-10 flex items-start gap-3 border-t border-line pt-6 text-xs leading-relaxed text-subtle">
            <ShieldCheck size={16} className="mt-px shrink-0 text-accent-500" />
            <p>Sessions are logged and every action is recorded for audit. Need access? Ask your manager to create your account.</p>
          </div>
        </div>
      </main>
    </div>
  );
}

/** Field: white with a fine border at rest, navy border and soft ring on focus. */
function fieldClass(invalid: boolean): string {
  return `h-12 w-full rounded-xl border bg-surface pl-11 pr-4 text-[15px] text-ink placeholder:text-subtle transition-[border-color,box-shadow]
    focus:outline-none focus-visible:outline-none focus:ring-4 dark:bg-raised
    ${invalid
      ? 'border-danger-300 focus:border-danger-500 focus:ring-danger-500/15'
      : 'border-line hover:border-primary-200 focus:border-primary-500 focus:ring-primary-500/15 dark:hover:border-primary-600'}`;
}

function Field({ id, label, icon, error, hint, trailing, children }: {
  id: string;
  label: string;
  icon: ReactNode;
  error?: string;
  hint?: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
        {hint && <span className="text-xs">{hint}</span>}
      </div>
      <div className="group relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle transition-colors group-focus-within:text-primary-600 dark:group-focus-within:text-primary-300">{icon}</span>
        {children}
        {trailing && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</span>}
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-danger-700 dark:text-danger-300" role="alert">{error}</p>}
    </div>
  );
}

/** Monogram crest: double brass ring around the initial, with the wordmark. */
function Crest({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3.5">
      <svg viewBox="0 0 48 48" className={compact ? 'h-9 w-9' : 'h-12 w-12'} aria-hidden>
        <circle cx="24" cy="24" r="22.5" fill={compact ? '#172c48' : 'none'} stroke="#c8a24b" strokeWidth="1" />
        <circle cx="24" cy="24" r="19" fill="none" stroke="#c8a24b" strokeOpacity="0.45" strokeWidth="0.75" />
        <text x="24" y="30.5" textAnchor="middle" fontSize="18" fontWeight="600" fill="#dcbd6f" fontFamily="Plus Jakarta Sans, sans-serif">L</text>
      </svg>
      <span>
        <span className={`block font-semibold tracking-[0.34em] ${compact ? 'text-sm text-ink' : 'text-lg text-white'}`}>LUXORA</span>
        {!compact && <span className="mt-0.5 block text-xs tracking-wide text-primary-300">Hotel operations</span>}
      </span>
    </div>
  );
}

/** A few still stars and a soft moon glow; atmosphere only. */
function Night() {
  const stars = [
    [58, 6], [66, 14], [74, 4], [82, 11], [90, 6], [95, 18], [70, 24], [86, 27], [62, 31], [78, 36], [93, 33], [52, 19],
  ];
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute -right-24 top-16 h-72 w-72 rounded-full bg-accent-300/10 blur-3xl" />
      {stars.map(([x, y], i) => (
        <span key={i} className="absolute rounded-full bg-accent-200" style={{ left: `${x}%`, top: `${y}%`, width: i % 3 ? 2 : 3, height: i % 3 ? 2 : 3, opacity: i % 2 ? 0.35 : 0.6 }} />
      ))}
    </div>
  );
}

/**
 * The hotel front at night: cornice and pediment, six floors of arched
 * windows (some lit, with a soft glow), flags, a striped canopy, twin
 * lanterns and the grand entrance. Brass hairlines on navy.
 */
function Facade() {
  const W = 760;
  const floors = 6;
  const cols = 9;
  const top = 120;
  const floorH = 64;
  const left = 110;
  const right = W - 110;
  const colW = (right - left) / cols;
  const base = top + floors * floorH;
  const ground = base + 150;
  const lit = new Set(['0-2', '0-7', '1-4', '2-1', '2-6', '3-3', '3-8', '4-0', '4-5', '5-2', '5-7']);

  const windows: { x: number; y: number; w: number; h: number; on: boolean }[] = [];
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const w = colW * 0.42;
      windows.push({ x: left + c * colW + (colW - w) / 2, y: top + f * floorH + 14, w, h: floorH - 26, on: lit.has(`${f}-${c}`) });
    }
  }
  const arch = (x: number, y: number, w: number, h: number) => `M${x} ${y + h} V${y + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2} V${y + h} Z`;

  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${ground + 10}`} preserveAspectRatio="xMidYMax meet" className="pointer-events-none relative z-0 mt-auto block h-[56vh] w-full" fill="none">
      <defs>
        <filter id="lx-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <linearGradient id="lx-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c8a24b" stopOpacity="0.07" />
          <stop offset="1" stopColor="#c8a24b" stopOpacity="0.015" />
        </linearGradient>
      </defs>

      <rect x={left - 20} y={top} width={right - left + 40} height={ground - top} fill="url(#lx-wall)" />

      <g stroke="#c8a24b" strokeWidth="1">
        {/* Flags */}
        {[left + 40, right - 40].map((x) => (
          <g key={x} strokeOpacity="0.55">
            <path d={`M${x} ${top - 8} V${top - 78}`} />
            <path d={`M${x} ${top - 78} h26 l-6 8 l6 8 h-26`} fill="#c8a24b" fillOpacity="0.18" />
          </g>
        ))}
        {/* Pediment & cornice */}
        <g strokeOpacity="0.7">
          <path d={`M${W / 2 - 110} ${top - 12} L${W / 2} ${top - 70} L${W / 2 + 110} ${top - 12}`} />
          <circle cx={W / 2} cy={top - 36} r="11" />
          <circle cx={W / 2} cy={top - 36} r="3" fill="#c8a24b" fillOpacity="0.6" />
          <path d={`M${left - 34} ${top - 12} H${right + 34}`} />
          <path d={`M${left - 24} ${top} H${right + 24}`} />
        </g>
        {/* Walls and floor bands */}
        <g strokeOpacity="0.45">
          <path d={`M${left - 20} ${top} V${ground}`} />
          <path d={`M${right + 20} ${top} V${ground}`} />
          {Array.from({ length: floors }).map((_, f) => <path key={f} d={`M${left - 20} ${top + (f + 1) * floorH} H${right + 20}`} strokeOpacity="0.25" />)}
          <path d={`M${left - 20} ${base} H${right + 20}`} strokeOpacity="0.6" />
        </g>

        {/* Window glow (lit rooms) */}
        <g filter="url(#lx-glow)" stroke="none">
          {windows.filter((w) => w.on).map((w, i) => <rect key={i} x={w.x - 4} y={w.y} width={w.w + 8} height={w.h + 4} fill="#dcbd6f" fillOpacity="0.45" />)}
        </g>
        {/* Windows */}
        {windows.map((w, i) => (
          <g key={i}>
            <path d={arch(w.x, w.y, w.w, w.h)} strokeOpacity={w.on ? 0.9 : 0.4} fill={w.on ? '#e8cf8f' : 'none'} fillOpacity={w.on ? 0.85 : 0} />
            <path d={`M${w.x + w.w / 2} ${w.y + 3} V${w.y + w.h}`} strokeOpacity={w.on ? 0.5 : 0.25} />
            <path d={`M${w.x - 3} ${w.y + w.h + 2} H${w.x + w.w + 3}`} strokeOpacity="0.35" />
          </g>
        ))}

        {/* Ground floor arcade */}
        {[left + 20, left + 90, right - 150, right - 80].map((x) => (
          <path key={x} d={arch(x, base + 40, 56, 110)} strokeOpacity="0.45" />
        ))}

        {/* Striped canopy */}
        <g strokeOpacity="0.8">
          <path d={`M${W / 2 - 130} ${base + 46} H${W / 2 + 130} L${W / 2 + 108} ${base + 18} H${W / 2 - 108} Z`} fill="#0b1a2c" />
          {Array.from({ length: 11 }).map((_, i) => {
            const x0 = W / 2 - 108 + i * (216 / 10);
            const x1 = W / 2 - 130 + i * (260 / 10);
            return <path key={i} d={`M${x0} ${base + 18} L${x1} ${base + 46}`} strokeOpacity="0.35" />;
          })}
          <path d={`M${W / 2 - 130} ${base + 46}${' q13 10 26 0'.repeat(10)}`} strokeOpacity="0.6" />
        </g>

        {/* Entrance */}
        <rect x={W / 2 - 48} y={base + 66} width="96" height={ground - base - 66} fill="#dcbd6f" fillOpacity="0.12" stroke="none" filter="url(#lx-glow)" />
        <path d={`M${W / 2 - 50} ${ground} V${base + 100} A50 50 0 0 1 ${W / 2 + 50} ${base + 100} V${ground}`} strokeOpacity="0.85" />
        <path d={`M${W / 2} ${base + 52} V${ground}`} strokeOpacity="0.5" />
        <path d={`M${W / 2 - 50} ${base + 100} H${W / 2 + 50}`} strokeOpacity="0.4" />

        {/* Lanterns */}
        {[W / 2 - 74, W / 2 + 74].map((x) => (
          <g key={x}>
            <circle cx={x} cy={base + 92} r="9" fill="#e8cf8f" fillOpacity="0.5" stroke="none" filter="url(#lx-glow)" />
            <path d={`M${x - 5} ${base + 86} h10 l-2 12 h-6 z`} fill="#e8cf8f" fillOpacity="0.7" strokeOpacity="0.8" />
            <path d={`M${x} ${base + 98} V${ground}`} strokeOpacity="0.5" />
          </g>
        ))}

        {/* Steps and street */}
        <g strokeOpacity="0.6">
          <path d={`M${W / 2 - 70} ${ground - 6} H${W / 2 + 70}`} />
          <path d={`M${W / 2 - 86} ${ground} H${W / 2 + 86}`} />
          <path d={`M0 ${ground + 0.5} H${W}`} strokeOpacity="0.3" />
        </g>
      </g>
    </svg>
  );
}

function NavigateToHome() {
  return <Navigate to="/" replace />;
}
