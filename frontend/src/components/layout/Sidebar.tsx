import { NavLink } from 'react-router-dom';
import {
  BarChart3, BedDouble, BookOpenText, CalendarRange, CalendarClock,
  Building2, ConciergeBell, CreditCard, Gauge, ScrollText,
  ShieldCheck, Sparkles, Users, Wrench, type LucideIcon,
} from 'lucide-react';
import { canAny } from '../../lib/permissions';
import { useAuth } from '../../app/providers/AuthProvider';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Any-of: the item shows when the user holds at least one. */
  permission?: string | string[];
}

const SECTIONS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Operations',
    items: [
      { to: '/dashboard', label: 'Command Center', icon: Gauge, permission: 'dashboard.view' },
      { to: '/reservations', label: 'Reservations', icon: BookOpenText, permission: 'reservations.view' },
      { to: '/timeline', label: 'Booking Timeline', icon: CalendarRange, permission: 'reservations.view' },
      { to: '/front-desk', label: 'Front Desk', icon: ConciergeBell, permission: ['frontdesk.checkin', 'frontdesk.checkout'] },
    ],
  },
  {
    heading: 'Property',
    items: [
      { to: '/rooms', label: 'Rooms', icon: BedDouble, permission: 'room-management.view' },
      { to: '/guests', label: 'Guests', icon: Users, permission: 'guests.view' },
      { to: '/housekeeping', label: 'Housekeeping', icon: Sparkles, permission: ['housekeeping.view', 'housekeeping.execute'] },
      { to: '/maintenance', label: 'Maintenance', icon: Wrench, permission: ['maintenance.view', 'maintenance.execute', 'maintenance.request'] },
      { to: '/services', label: 'Services', icon: Building2, permission: 'services.view' },
    ],
  },
  {
    heading: 'Business',
    items: [
      { to: '/billing', label: 'Billing', icon: CreditCard, permission: 'billing.view' },
      { to: '/pricing', label: 'Pricing Engine', icon: CalendarClock, permission: 'pricing.view' },
      { to: '/reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { to: '/staff', label: 'Staff & Access', icon: ShieldCheck, permission: 'staff.view' },
      { to: '/activity', label: 'Activity Log', icon: ScrollText, permission: 'activity.view' },
    ],
  },
];

export function Sidebar(): React.JSX.Element {
  const { user } = useAuth();

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-line bg-surface">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-6">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary-800 text-sm font-bold text-accent-300">L</div>
        <p className="text-[15px] font-bold tracking-[0.14em] text-ink">LUXORA</p>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-6" aria-label="Main">
        {SECTIONS.map((section) => {
          const items = section.items.filter((i) => !i.permission || canAny(user, ([] as string[]).concat(i.permission)));
          if (items.length === 0) return null;
          return (
            <div key={section.heading}>
              <p className="px-3 pb-1.5 text-xs font-medium text-subtle">{section.heading}</p>
              <ul className="space-y-px">
                {items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors ${
                          isActive
                            ? 'bg-primary-50 font-semibold text-primary-800 dark:bg-primary-500/15 dark:text-primary-100'
                            : 'text-muted hover:bg-raised hover:text-ink'
                        }`
                      }
                    >
                      <item.icon size={16} strokeWidth={1.75} className="shrink-0" />
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
