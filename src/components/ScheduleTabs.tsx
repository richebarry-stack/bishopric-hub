import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { SCHEDULE_TABS } from '../lib/navItems';

/** One "Schedule" area: a tab bar over the bishop and counselor calendars, interview booking, tithing declaration and out of town.
 *  Each tab keeps its own address, so old links and bookmarks still open the right page. Only the Bishopric hub shows the tabs. */
export default function ScheduleTabs({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { user, selectedHub } = useAuth();
  const inBh = !!user && ['both', 'bh'].includes(user.hub || 'both') && selectedHub !== 'wc' && selectedHub !== 'yc';
  if (!inBh) return <>{children}</>;
  return (
    <>
      <nav aria-label="Schedule" className="-mt-1 mb-4 border-b border-gray-200 overflow-x-auto">
        <div className="flex gap-1 min-w-max">
          {SCHEDULE_TABS.map(t => {
            const active = pathname === t.path;
            return (
              <Link key={t.path} to={t.path} aria-current={active ? 'page' : undefined}
                className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
                  active ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300'
                }`}>
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
    </>
  );
}
