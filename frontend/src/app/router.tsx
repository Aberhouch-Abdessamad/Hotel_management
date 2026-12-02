import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { RequireAuth } from '../components/layout/AppLayout';
import { useAuth } from './providers/AuthProvider';
import { canAny } from '../lib/permissions';
import { EmptyState } from '../components/ui/EmptyState';
import { LoginPage } from '../features/auth/LoginPage';


/* Route-level code splitting: each module loads on first visit. */
const StaffPage = lazy(() => import('../features/staff/StaffPage').then((m) => ({ default: m.StaffPage })));
const ActivityLogPage = lazy(() => import('../features/staff/StaffPage').then((m) => ({ default: m.ActivityLogPage })));
const RoomsPage = lazy(() => import('../features/rooms/RoomsPage').then((m) => ({ default: m.RoomsPage })));
const GuestsPage = lazy(() => import('../features/guests/GuestsPage').then((m) => ({ default: m.GuestsPage })));
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ReservationsPage = lazy(() => import('../features/reservations/ReservationsPage').then((m) => ({ default: m.ReservationsPage })));
const TimelinePage = lazy(() => import('../features/timeline/TimelinePage').then((m) => ({ default: m.TimelinePage })));
const FrontDeskPage = lazy(() => import('../features/frontdesk/FrontDeskPage').then((m) => ({ default: m.FrontDeskPage })));
const HousekeepingPage = lazy(() => import('../features/housekeeping/HousekeepingPage').then((m) => ({ default: m.HousekeepingPage })));
const MaintenancePage = lazy(() => import('../features/maintenance/MaintenancePage').then((m) => ({ default: m.MaintenancePage })));
const ServicesPage = lazy(() => import('../features/services/ServicesPage').then((m) => ({ default: m.ServicesPage })));
const BillingPage = lazy(() => import('../features/billing/BillingPage').then((m) => ({ default: m.BillingPage })));
const PricingPage = lazy(() => import('../features/pricing/PricingPage').then((m) => ({ default: m.PricingPage })));
const ReportsPage = lazy(() => import('../features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));

/**
 * Client-side gating filters what each role can reach; the API enforces
 * authorization on every request, so navigation guards are a convenience,
 * never a security boundary.
 */
function Gate({ any, children }: { any: string[]; children: ReactNode }) {
  const { user } = useAuth();
  if (canAny(user, any)) {
    return <Suspense fallback={<div className="p-6 text-sm text-subtle">Loading module…</div>}>{children}</Suspense>;
  }
  return (
    <div className="p-10">
      <EmptyState icon={<ShieldAlert size={18} />} title="No access to this module" description="Your role does not include this area. Ask an administrator if you need it." />
    </div>
  );
}

/** Landing page per role: housekeepers and technicians start on their queue. */
function Home() {
  const { user } = useAuth();
  if (canAny(user, ['dashboard.view'])) return <Navigate to="/dashboard" replace />;
  if (canAny(user, ['housekeeping.execute'])) return <Navigate to="/housekeeping" replace />;
  if (canAny(user, ['maintenance.execute'])) return <Navigate to="/maintenance" replace />;
  return <Navigate to="/guests" replace />;
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/dashboard', element: <Gate any={['dashboard.view']}><DashboardPage /></Gate> },
      { path: '/reservations', element: <Gate any={['reservations.view']}><ReservationsPage /></Gate> },
      { path: '/timeline', element: <Gate any={['reservations.view']}><TimelinePage /></Gate> },
      { path: '/front-desk', element: <Gate any={['frontdesk.checkin', 'frontdesk.checkout']}><FrontDeskPage /></Gate> },
      { path: '/rooms', element: <Gate any={['room-management.view']}><RoomsPage /></Gate> },
      { path: '/guests', element: <Gate any={['guests.view']}><GuestsPage /></Gate> },
      { path: '/housekeeping', element: <Gate any={['housekeeping.view', 'housekeeping.execute']}><HousekeepingPage /></Gate> },
      { path: '/maintenance', element: <Gate any={['maintenance.view', 'maintenance.execute', 'maintenance.request']}><MaintenancePage /></Gate> },
      { path: '/services', element: <Gate any={['services.view']}><ServicesPage /></Gate> },
      { path: '/billing', element: <Gate any={['billing.view']}><BillingPage /></Gate> },
      { path: '/pricing', element: <Gate any={['pricing.view']}><PricingPage /></Gate> },
      { path: '/reports', element: <Gate any={['reports.view']}><ReportsPage /></Gate> },
      { path: '/staff', element: <Gate any={['staff.view']}><StaffPage /></Gate> },
      { path: '/activity', element: <Gate any={['activity.view']}><ActivityLogPage /></Gate> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);

export function Router(): React.JSX.Element {
  return <RouterProvider router={router} />;
}
