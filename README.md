# LUXORA — Intelligent Hotel Operations Platform

Single-property hotel operations platform: reservations, visual booking timeline, front desk, housekeeping, maintenance, services, billing, pricing engine, revenue analytics and real-time operations — Laravel 12 API + React/TypeScript SPA.

## Architecture

```
backend/   Laravel 12 · Sanctum (bearer tokens) · Spatie RBAC · Reverb · Scheduler
  app/Services/
    Reservations/  AvailabilityService (overlap + maintenance rules), ReservationService (create/modify/move/confirm/cancel/no-show)
    Pricing/       PricingService (rules engine + quotes), PricingInsightService (rate calendar + historical evidence)
    FrontDesk/     FrontDeskService (check-in, walk-in, check-out preview, check-out)
    Billing/       BillingService (folios, invoices, payments, deposits, refunds — all audit-logged)
    Operations/    HousekeepingService, MaintenanceService
    Services/      ServiceOrderService (ancillary charges → folio)
    Analytics/     ReportService (Occupancy, ADR, RevPAR, revenue, collections, AR aging), DashboardService
    Notifications/ Notifier (DB + Reverb notifications, after-commit) · Rooms/RoomStatusService (single gateway for room state)
  app/Http/        thin controllers · Form Requests · API Resources · Idempotency middleware · policies
frontend/  React 19 · TypeScript · Tailwind v4 · React Router · Axios · Recharts · Laravel Echo
  src/api/         typed API clients per domain
  src/features/    one folder per module (dashboard, reservations, timeline, frontdesk, housekeeping, …)
```

### Business rules enforced on the server
- **No double booking.** Every inventory write locks the affected room rows (`SELECT … FOR UPDATE`, ordered by id), re-checks the half-open overlap `existing.in < new.out AND existing.out > new.in`, then writes — all in one transaction.
- **Maintenance blocks sales.** Rooms in *Maintenance* or with an unresolved room-blocking request are never offered or bookable.
- **Prices are frozen per night** on `reservation_rooms.nightly_rates`; rule changes never rewrite existing bookings.
- **Room lifecycle:** check-out → *Needs Cleaning* + automatic turnover task → *Cleaning* when started → *Available* only after completion **and** inspection (configurable). Verified repairs go to *Needs Cleaning* + a deep-clean task.
- **Financial integrity:** issued invoices are immutable except through audited lines, payments and refunds; refunds cannot exceed what remains refundable; duplicate submissions are rejected via `Idempotency-Key` (24 h replay cache + unique key on payments).
- **Authorization** is enforced by route permission middleware, policies (task ownership) and service checks; the UI only mirrors it.

## Running locally

```bash
# backend
cd backend
composer install
php artisan migrate            # adds the new tables to an existing database
php artisan db:seed            # idempotent; operational history is only seeded into an empty reservations table
# or, for a clean demo database:  php artisan migrate:fresh --seed   (DESTROYS existing data)
php artisan serve              # http://127.0.0.1:8000
php artisan queue:work         # broadcasts are queued
php artisan reverb:start       # realtime (optional — pages fall back to refresh/polling)
php artisan schedule:work      # night audit, morning prep, departure reminders

# frontend
cd frontend
npm install
npm run dev                    # http://localhost:5173
```

Frontend `.env` (see `.env.example`): `VITE_API_URL`, and for realtime `VITE_REVERB_APP_KEY / HOST / PORT / SCHEME` matching `REVERB_*` in `backend/.env`.

The code is portable between SQLite and MySQL (the spec target). For MySQL set `DB_CONNECTION=mysql` and the `DB_*` values in `backend/.env`; row locking is only fully effective on MySQL/InnoDB.

### Demo accounts (password `luxora2026`)
| Role | Email |
|---|---|
| Super Admin | admin@luxora.test |
| Hotel Manager | manager@luxora.test |
| Receptionist | receptionist@luxora.test |
| Accountant | accountant@luxora.test |
| Housekeeping Staff | housekeeping@luxora.test |
| Maintenance Staff | maintenance@luxora.test |

### Scheduled automation (`routes/console.php`)
| Command | When | What |
|---|---|---|
| `luxora:night-audit` | 02:00 | Auto no-show past the grace window (releases rooms), expire unconfirmed holds, flag overdue invoices |
| `luxora:morning-prep` | 06:00 | Hold clean rooms (*Reserved*) for today's arrivals, notify desk of departures |
| `luxora:departure-reminder` | 11:30 | Alert reception about departures not processed after check-out time |

## Analytics definitions
- Occupancy = room nights sold ÷ (active rooms × nights)
- ADR = room revenue ÷ room nights sold · RevPAR = room revenue ÷ room nights available
- Room revenue = frozen nightly rates of confirmed / in-house / departed stays, net of booking discount
- Revenue (accrual) = folio lines by service date, excl. tax · Collections = deposits + payments − refunds by payment date
- Pricing "suggested rate" = the exact rule-based rate; historical ADR/occupancy are shown as evidence only (no predictive model).
