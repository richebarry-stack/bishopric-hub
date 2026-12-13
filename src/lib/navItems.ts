export const NAV_ITEMS: { path: string; label: string; icon: string; adminOnly?: boolean; roles?: string[] }[] = [
  { path: '/', label: 'Dashboard', icon: '⌂' },
  { path: '/current-sacrament', label: 'Current Sacrament Meeting', icon: '♫' },
  { path: '/calendaring', label: 'Calendar Events', icon: '▣' },
  { path: '/calling-pipeline', label: 'Calling Pipeline', icon: '◉' },
  { path: '/youth-calling-pipeline', label: 'Youth Calling Pipeline', icon: '◉' },
  { path: '/all-callings', label: 'All Callings', icon: '◍' },
  { path: '/youth-activities', label: 'Youth Activities', icon: '⬡' },
  { path: '/sacrament-planning', label: 'Sacrament Planning', icon: '♪' },
  { path: '/tasks', label: 'Action Items', icon: '☑' },
  { path: '/member-needs', label: 'Member Needs', icon: '♥' },
  { path: '/member-care', label: 'New & Returning Members', icon: '✚' },
  { path: '/welfare', label: 'Welfare Follow-up', icon: '🔒' },
  { path: '/funerals', label: 'Funerals', icon: '✿' },
  { path: '/gluten-free', label: 'Gluten Free', icon: '⊘' },
  { path: '/homebound-sacrament', label: 'Homebound Sacrament', icon: '⌂' },
  { path: '/interview-booking', label: 'Interview Booking', icon: '🗓' },
  { path: '/missionary-pipeline', label: 'Missionary Pipeline', icon: '✈' },
  { path: '/youth-interviews', label: 'Youth Interviews', icon: '◎' },
  { path: '/temple-interviews', label: 'Adult Temple Interviews', icon: '◈' },
  { path: '/other-interviews', label: 'Other Interviews', icon: '◐' },
  { path: '/babies', label: 'Babies', icon: '★' },
  { path: '/out-of-town', label: 'Out of Town', icon: '⇢' },
  { path: '/bishop-schedule', label: 'Bishop Schedule', icon: '🕐' },
  { path: '/counselor-schedule', label: 'Counselor Schedule', icon: '🕐' },
  { path: '/assignments', label: 'Bishopric Assignments', icon: '⟳' },
  { path: '/current-bishopric-meeting', label: 'Current Bishopric Meeting', icon: '▤' },
  { path: '/bishopric-meetings', label: 'Bishopric Meeting Planning', icon: '▦' },
  { path: '/important-links', label: 'Important Links', icon: '⇗' },
  { path: '/speakers-and-prayers', label: 'Speakers & Prayers', icon: '⊞' },
  { path: '/speaking-invitations', label: 'Speaking Invitations', icon: '✉' },
  { path: '/sacrament-music', label: 'Sacrament Music', icon: '♬' },
  { path: '/covenant-path', label: 'Covenant Path', icon: '↗' },
  { path: '/not-attending', label: 'Not Attending Classes', icon: '◌' },
  { path: '/ward-members', label: 'Ward Members', icon: '♟' },
  { path: '/users', label: 'Users', icon: '⊕' },
  { path: '/email-notifications', label: 'Automation & Notifications', icon: '✉', adminOnly: true },
  { path: '/hub-suggestions', label: 'Hub Suggestions', icon: '◈' },
  { path: '/help', label: 'Help', icon: '?' },
  { path: '/privacy', label: 'Privacy Policy', icon: '🔒' },
];

export const WC_DASHBOARD_ITEM = { path: '/', label: 'Dashboard', icon: '⌂' };
export const WC_NAV_CATEGORIES: { label: string; items: { path: string; label: string; icon: string }[] }[] = [
  {
    label: 'Ward Council',
    items: [
      { path: '/wc-meetings',           label: 'WC Meeting Assignments', icon: '▦' },
      { path: '/wc-discussion-topics',  label: 'Discussion Topics',      icon: '◈' },
      { path: '/wc-wins',               label: 'Wins for the Ward',      icon: '★' },
      { path: '/wc-members',            label: 'Ward Council Members',   icon: '⊕' },
      { path: '/yc-meetings',           label: 'Youth Council Meetings', icon: '▦' },
    ],
  },
  {
    label: 'Ward Care',
    items: [
      { path: '/wc-family-needs', label: 'Member Needs', icon: '♥' },
      { path: '/member-care',     label: 'New & Returning Members', icon: '✚' },
      { path: '/funerals',        label: 'Funerals',      icon: '✿' },
      { path: '/babies',          label: 'Babies',        icon: '◌' },
      { path: '/gluten-free',     label: 'Gluten Free',   icon: '⊘' },
      { path: '/not-attending',   label: 'Not Attending Classes', icon: '◌' },
    ],
  },
  {
    label: 'Sacrament Meeting',
    items: [
      { path: '/current-sacrament', label: 'Current Sacrament Meeting', icon: '♫' },
    ],
  },
  {
    label: 'Calendar',
    items: [
      { path: '/calendaring',      label: 'Calendar of Events', icon: '▣' },
      { path: '/youth-activities', label: 'Youth Calendar',     icon: '⬡' },
      { path: '/tasks',            label: 'Action Items',       icon: '☑' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { path: '/hub-suggestions', label: 'Hub Suggestions', icon: '✎' },
      { path: '/help',            label: 'Help',            icon: '?' },
      { path: '/privacy',         label: 'Privacy Policy',  icon: '🔒' },
    ],
  },
];

export const YC_NAV_ITEMS = [
  { path: '/youth-activities', label: 'Youth Calendar', icon: '⬡' },
  { path: '/yc-meetings', label: 'Youth Council Meetings', icon: '▦' },
  { path: '/gluten-free', label: 'Gluten Free', icon: '⊘' },
  { path: '/help', label: 'Help', icon: '?' },
  { path: '/privacy', label: 'Privacy Policy', icon: '🔒' },
];

// The Music Coordinator's hub: the sacrament music only.
export const MUSIC_NAV_ITEMS = [
  { path: '/sacrament-music', label: 'Sacrament Music', icon: '♬' },
  { path: '/help', label: 'Help', icon: '?' },
  { path: '/privacy', label: 'Privacy Policy', icon: '🔒' },
];

export const CAL_NAV_ITEMS = [
  { path: '/calendaring', label: 'Calendar of Events', icon: '▣' },
  { path: '/help', label: 'Help', icon: '?' },
  { path: '/privacy', label: 'Privacy Policy', icon: '🔒' },
];

export const BH_DASHBOARD_ITEM = { path: '/', label: 'Dashboard', icon: 'ti-home' };
export type BhNavItem = { path: string; label: string; icon: string; adminOnly?: boolean; roles?: string[]; keywords?: string };
export const BH_NAV_CATEGORIES: { label: string; items: BhNavItem[] }[] = [
  {
    label: 'Sacrament Meeting',
    items: [
      { path: '/current-sacrament',    label: 'Current Sacrament Meeting', icon: 'ti-music', keywords: 'program agenda conducting' },
      { path: '/speakers-and-prayers', label: 'Speakers & Prayers',        icon: 'ti-microphone', keywords: 'talks' },
      { path: '/sacrament-planning',   label: 'Sacrament Planning',        icon: 'ti-notebook'        },
      { path: '/sacrament-music',      label: 'Sacrament Music',           icon: 'ti-playlist', keywords: 'hymns' },
      { path: '/speaking-invitations', label: 'Speaking Invitations',      icon: 'ti-mail-forward'    },
    ],
  },
  {
    label: 'Bishopric',
    items: [
      { path: '/current-bishopric-meeting', label: 'Current Bishopric Meeting', icon: 'ti-clipboard-text', keywords: 'agenda' },
      { path: '/bishop-schedule',      label: 'Bishopric Schedule',     icon: 'ti-calendar-time', keywords: 'bishop counselor calendar appointments interview booking tithing declaration out of town' },
      { path: '/tasks',                label: 'Action Items',           icon: 'ti-checklist', keywords: 'tasks to-do' },
      { path: '/bishopric-meetings',   label: 'Bishopric Meeting Planning', icon: 'ti-users'       },
      { path: '/assignments',          label: 'Bishopric Assignments',  icon: 'ti-list-check'      },
    ],
  },
  {
    label: 'Callings',
    items: [
      { path: '/calling-pipeline',     label: 'Calling Pipeline',    icon: 'ti-user-check', keywords: 'release sustain set apart' },
      { path: '/youth-calling-pipeline', label: 'Youth Calling Pipeline', icon: 'ti-user-star' },
      { path: '/all-callings',         label: 'All Callings',        icon: 'ti-list-details', keywords: 'lcr organizations' },
    ],
  },
  {
    label: 'Interviews',
    items: [
      { path: '/temple-interviews',    label: 'Adult Temple Interviews', icon: 'ti-building-church', keywords: 'recommend' },
      { path: '/youth-interviews',     label: 'Youth Interviews',        icon: 'ti-clipboard-list' },
      { path: '/other-interviews',     label: 'Other Interviews',        icon: 'ti-clipboard-text'  },
    ],
  },
  {
    label: 'Members',
    items: [
      { path: '/member-needs',         label: 'Member Needs',        icon: 'ti-heart'           },
      { path: '/member-care',          label: 'New & Returning Members', icon: 'ti-user-plus', keywords: 'move in' },
      { path: '/welfare',              label: 'Welfare Follow-up',   icon: 'ti-lock', keywords: 'fast offering' },
      { path: '/homebound-sacrament',  label: 'Homebound Sacrament', icon: 'ti-home'            },
      { path: '/funerals',             label: 'Funerals',            icon: 'ti-flower'          },
      { path: '/babies',               label: 'Babies',              icon: 'ti-baby-carriage', keywords: 'blessing' },
      { path: '/gluten-free',          label: 'Gluten Free',         icon: 'ti-wheat-off', keywords: 'bread' },
    ],
  },
  {
    label: 'Missionary & Covenant Path',
    items: [
      { path: '/missionary-pipeline',  label: 'Missionary Pipeline', icon: 'ti-compass', keywords: 'mission papers' },
      { path: '/ordinances',           label: 'Ordinances',          icon: 'ti-droplet', keywords: 'baptism priesthood endowment' },
      { path: '/covenant-path',        label: 'Covenant Path',       icon: 'ti-route'           },
      { path: '/not-attending',        label: 'Not Attending Classes', icon: 'ti-user-off'      },
    ],
  },
  {
    label: 'Calendar',
    items: [
      { path: '/calendaring',          label: 'Calendar Events',  icon: 'ti-calendar-event' },
      { path: '/youth-activities',     label: 'Youth Activities', icon: 'ti-run'            },
      { path: '/yc-meetings',          label: 'Youth Council Meetings', icon: 'ti-users-group' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { path: '/ward-members',         label: 'Ward Members',        icon: 'ti-address-book', keywords: 'directory roster' },
      { path: '/annual-duties',        label: 'Annual Duties',       icon: 'ti-calendar-stats'            },
      { path: '/users',                label: 'Users',               icon: 'ti-user-cog'                  },
      { path: '/email-notifications',  label: 'Automation & Notifications', icon: 'ti-mail', adminOnly: true, keywords: 'email reminders' },
      { path: '/important-links',      label: 'Important Links',     icon: 'ti-link'                      },
      { path: '/hub-suggestions',      label: 'Hub Suggestions',     icon: 'ti-bulb'                      },
      { path: '/help',                 label: 'Help',                icon: 'ti-help-circle'               },
      { path: '/privacy',              label: 'Privacy Policy',      icon: 'ti-lock'                      },
    ],
  },
];

/** The Schedule sidebar link covers these pages; they share a tab bar. */
export const SCHEDULE_TABS = [
  { path: '/bishop-schedule',      label: 'Bishop' },
  { path: '/counselor-schedule',   label: 'Counselors' },
  { path: '/interview-booking',    label: 'Interview Booking' },
  { path: '/tithing-declarations', label: 'Tithing Declaration' },
  { path: '/out-of-town',          label: 'Out of Town' },
];
/** My Actions and My Notes & To-Dos share one sidebar link. */
export const MY_TABS = [
  { path: '/my-actions', label: 'Actions' },
  { path: '/my-notes',   label: 'Notes & To-Dos' },
];
/** The sidebar link to highlight for a page (a schedule tab highlights Schedule; My Notes highlights My Actions). */
export const navPathFor = (path: string) =>
  SCHEDULE_TABS.some(t => t.path === path) ? '/bishop-schedule' : path === '/my-notes' ? '/my-actions' : path;

/** Search: every word typed must appear in the label or its keywords. */
export function matchesNavSearch(item: { label: string; keywords?: string }, query: string): boolean {
  const hay = `${item.label} ${item.keywords || ''}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

export const BH_ALL_ITEMS: BhNavItem[] = [BH_DASHBOARD_ITEM, ...BH_NAV_CATEGORIES.flatMap(cat => cat.items)];

// Flattened path → friendly label map (for the presence indicator), covering every hub's pages.
const PATH_LABELS: Record<string, string> = {};
for (const item of [
  ...BH_ALL_ITEMS,
  WC_DASHBOARD_ITEM, ...WC_NAV_CATEGORIES.flatMap(cat => cat.items),
  ...YC_NAV_ITEMS, ...CAL_NAV_ITEMS,
]) {
  if (!(item.path in PATH_LABELS)) PATH_LABELS[item.path] = item.label;
}
for (const t of SCHEDULE_TABS) PATH_LABELS[t.path] = t.path === '/bishop-schedule' ? 'Bishop Schedule' : t.path === '/counselor-schedule' ? 'Counselor Schedule' : t.label;
export function pathLabel(path: string): string {
  if (PATH_LABELS[path]) return PATH_LABELS[path];
  const segment = path.split('/').filter(Boolean).pop();
  return segment ? segment.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Dashboard';
}

export const NAV_ORDER_KEY = (userId: number) => `nav_order_${userId}`;
export const LAST_VISITED_KEY = 'last_visited_page';

export function loadOrder(userId: number): string[] {
  try {
    const stored = localStorage.getItem(NAV_ORDER_KEY(userId));
    if (stored) {
      const parsed: string[] = JSON.parse(stored);
      const valid = parsed.filter(p => NAV_ITEMS.some(n => n.path === p));
      const newItems = NAV_ITEMS.filter(n => !valid.includes(n.path)).map(n => n.path);
      return [...valid, ...newItems];
    }
  } catch { /* ignore */ }
  return NAV_ITEMS.map(n => n.path);
}
