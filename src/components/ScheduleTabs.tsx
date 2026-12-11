import type { ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { SCHEDULE_TABS } from '../lib/navItems';
import PageTabs from './PageTabs';

/** One "Bishopric Schedule" area: the bishop and counselor calendars, interview booking, tithing declaration and out of town.
 *  Only the Bishopric hub shows the tabs. */
export default function ScheduleTabs({ children }: { children: ReactNode }) {
  const { user, selectedHub } = useAuth();
  const inBh = !!user && ['both', 'bh'].includes(user.hub || 'both') && selectedHub !== 'wc' && selectedHub !== 'yc';
  if (!inBh) return <>{children}</>;
  return <PageTabs label="Bishopric Schedule" tabs={SCHEDULE_TABS}>{children}</PageTabs>;
}
