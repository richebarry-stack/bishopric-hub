import { CALLING_GROUPS } from './callingGroups';
export const SECURITY_QUESTIONS = [
  'What was the name of your first pet?',
  "What is your mother's maiden name?",
  'What was the name of your elementary school?',
  'What was the make of your first car?',
  'What city were you born in?',
  'What is the name of the street you grew up on?',
  'What was your childhood nickname?',
  'What is the middle name of your oldest sibling?',
  'What is the name of the town where your parents met?',
  'What was the name of your favorite teacher?',
];

export const BISHOPRIC_CALLINGS = [
  'Bishop',
  'First Counselor',
  'Second Counselor',
  'Clerk',
  'Executive Secretary',
  'Assistant Executive Secretary',
  'Assistant Clerk',
  'High Councilor',
];

export const WC_CALLINGS = [
  'Elders Quorum President',
  'Elders Quorum First Counselor',
  'Elders Quorum Second Counselor',
  'Relief Society President',
  'Relief Society First Counselor',
  'Relief Society Second Counselor',
  'Young Women President',
  'Young Women First Counselor',
  'Young Women Second Counselor',
  'Primary President',
  'Primary First Counselor',
  'Primary Second Counselor',
  'Sunday School President',
  'Sunday School First Counselor',
  'Sunday School Second Counselor',
  'Ward Mission Leader',
  'Ward Temple and Family History Leader',
];

export const YC_CALLINGS = [
  // Advisers
  'Builders of Faith Adviser',
  'Builders of Faith Second Adviser',
  'Messengers of Hope Adviser',
  'Messengers of Hope Second Adviser',
  'Gatherers of Light Adviser',
  'Gatherers of Light Second Adviser',
  'Priests Quorum Adviser',
  'Priests Quorum Second Adviser',
  'Teachers Quorum Adviser',
  'Teachers Quorum Second Adviser',
  'Deacons Quorum Adviser',
  'Deacons Quorum Second Adviser',
  'Young Women Secretary',
  // Young Women class presidencies
  'Builders of Faith President',
  'Builders of Faith First Counselor',
  'Builders of Faith Second Counselor',
  'Builders of Faith Secretary',
  'Messengers of Hope President',
  'Messengers of Hope First Counselor',
  'Messengers of Hope Second Counselor',
  'Messengers of Hope Secretary',
  'Gatherers of Light President',
  'Gatherers of Light First Counselor',
  'Gatherers of Light Second Counselor',
  'Gatherers of Light Secretary',
  // Priests Quorum presidency (bishop is president)
  'Priests Quorum First Assistant',
  'Priests Quorum Second Assistant',
  'Priests Quorum Secretary',
  // Teachers Quorum presidency
  'Teachers Quorum President',
  'Teachers Quorum First Counselor',
  'Teachers Quorum Second Counselor',
  'Teachers Quorum Secretary',
  // Deacons Quorum presidency
  'Deacons Quorum President',
  'Deacons Quorum First Counselor',
  'Deacons Quorum Second Counselor',
  'Deacons Quorum Secretary',
];

export const CAL_CALLINGS = [
  'Music Coordinator',
  'Ward Bulletin Specialist',
];

export const CHURCH_ROLES = [
  ...BISHOPRIC_CALLINGS,
  ...WC_CALLINGS,
  ...YC_CALLINGS,
  ...CAL_CALLINGS,
];

export function hubForChurchRole(role: string): string {
  if (BISHOPRIC_CALLINGS.includes(role)) return 'both';
  if (WC_CALLINGS.includes(role)) return 'wc';
  if (YC_CALLINGS.includes(role)) return 'yc';
  if (CAL_CALLINGS.includes(role)) return 'cal';
  return 'wc';
}

export const HUB_LABELS: Record<string, string> = {
  both: 'Bishopric and WC Hubs',
  wc: 'Ward Council Only',
  yc: 'Youth Council',
  cal: 'Calendar',
};

export const CALLING_STATUSES = [
  '1. Discussion',
  '1.5 On hold',
  '2. Pray about',
  '3. Approved and assigned',
  '3.5 With stake',
  '4. Called & accepted',
  '5. Call & accepted, handle in class/quorum',
  '5.5 With elders quorum',
  '6. Sustained',
  '7. Set apart',
  '8. Calling complete',
  '9. In release discussion',
  '10. Need to release',
  '11. Need to thank at pulpit',
  '11.5 Release in class/quorum',
  '11.7 Release in elders quorum',
  '12. Released',
  '13. Release complete',
  '14. Declined',
];

// Which of the statuses above apply to a pipeline entry of type 'Calling' vs
// 'Release' — a calling runs 1-8 (plus a decline, which can only happen during
// the calling process) and a release runs 9-13. 8 and 13 (Complete) mean LCR is
// fully up to date, so the entry needs no more tracking and can be deleted. Used to keep the Status dropdown
// from offering the wrong entry's stages.
export const CALLING_TYPE_STATUSES = [
  '1. Discussion', '1.5 On hold', '2. Pray about', '3. Approved and assigned', '3.5 With stake', '4. Called & accepted',
  '5. Call & accepted, handle in class/quorum', '5.5 With elders quorum', '6. Sustained', '7. Set apart', '8. Calling complete', '14. Declined',
];
// '2. Pray about' sits between discussion and decision for releases too, so a
// release can show on the Pray About list alongside callings. '1.5 On hold'
// (hub suggestion #37) parks an entry between discussion and praying about it.
export const RELEASE_TYPE_STATUSES = [
  '9. In release discussion', '1.5 On hold', '2. Pray about', '10. Need to release', '11. Need to thank at pulpit', '11.5 Release in class/quorum', '11.7 Release in elders quorum', '12. Released', '13. Release complete',
];
// Youth quorum and class callings are sustained and released in the quorum or class, so the
// Youth Calling Pipeline doesn't offer the sacrament meeting (pulpit) steps, and the Calling
// Pipeline doesn't offer the class release step.
export const YOUTH_ONLY_STATUSES = new Set(['11.5 Release in class/quorum']);
// Elders quorum callings other than the presidency (shared/eqCallings.ts) are extended,
// sustained, set apart and released by the elders quorum; the clerk still records them.
// They aren't youth callings, so the Youth Calling Pipeline doesn't offer these steps.
export const EQ_ONLY_STATUSES = new Set(['5.5 With elders quorum', '11.7 Release in elders quorum']);
export const PULPIT_STATUSES = new Set(['4. Called & accepted', '11. Need to thank at pulpit']);

export const CALLING_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  '1. Discussion': { bg: 'bg-gray-100', text: 'text-gray-700' },
  '1.5 On hold': { bg: 'bg-slate-200', text: 'text-slate-700' },
  '2. Pray about': { bg: 'bg-yellow-100', text: 'text-yellow-800' },
  '3. Approved and assigned': { bg: 'bg-blue-100', text: 'text-blue-800' },
  '3.5 With stake': { bg: 'bg-indigo-100', text: 'text-indigo-800' },
  '4. Called & accepted': { bg: 'bg-green-100', text: 'text-green-800' },
  '5. Call & accepted, handle in class/quorum': { bg: 'bg-green-50', text: 'text-green-700' },
  '5.5 With elders quorum': { bg: 'bg-teal-100', text: 'text-teal-800' },
  '6. Sustained': { bg: 'bg-purple-100', text: 'text-purple-800' },
  '7. Set apart': { bg: 'bg-pink-100', text: 'text-pink-800' },
  '8. Calling complete': { bg: 'bg-emerald-100', text: 'text-emerald-800' },
  '9. In release discussion': { bg: 'bg-yellow-100', text: 'text-yellow-800' },
  '10. Need to release': { bg: 'bg-orange-100', text: 'text-orange-800' },
  '11. Need to thank at pulpit': { bg: 'bg-red-100', text: 'text-red-800' },
  '11.5 Release in class/quorum': { bg: 'bg-orange-50', text: 'text-orange-700' },
  '11.7 Release in elders quorum': { bg: 'bg-teal-50', text: 'text-teal-700' },
  '12. Released': { bg: 'bg-gray-100', text: 'text-gray-600' },
  '13. Release complete': { bg: 'bg-emerald-100', text: 'text-emerald-800' },
  '14. Declined': { bg: 'bg-red-50', text: 'text-red-700' },
};

export const INTERVIEW_TYPES = [
  'Youth 12-15',
  'Youth 16-17',
  'Calling',
  'Setting Apart',
  'Endowed Temple Rec',
  'Patriarchal Blessing',
  'Limited',
  'Eccl Endorsement',
  'Before Mission',
  'Post-Mission',
  'Other',
];

export const SETUP_STATUSES = ['Not started', 'Contacted', 'Scheduled', 'Done'];

export const SETUP_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  'Not started': { bg: 'bg-gray-100', text: 'text-gray-600' },
  'Contacted': { bg: 'bg-yellow-100', text: 'text-yellow-800' },
  'Scheduled': { bg: 'bg-blue-100', text: 'text-blue-800' },
  'Done': { bg: 'bg-green-100', text: 'text-green-800' },
};

export const INTERVIEW_STATUSES = [
  'Unassigned',
  'Assigned',
  'Contacted for Interview',
  'Scheduled for Interview',
  'Need to see Bishop',
  'Interviewed',
  'Delivered/Complete',
  'On Hold',
  'Needs to be sustained',
];

export const INTERVIEW_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  'Unassigned': { bg: 'bg-gray-100', text: 'text-gray-600' },
  'Assigned': { bg: 'bg-blue-100', text: 'text-blue-800' },
  'Contacted for Interview': { bg: 'bg-yellow-100', text: 'text-yellow-800' },
  'Scheduled for Interview': { bg: 'bg-orange-100', text: 'text-orange-800' },
  'Need to see Bishop': { bg: 'bg-purple-100', text: 'text-purple-800' },
  'Interviewed': { bg: 'bg-green-50', text: 'text-green-700' },
  'Delivered/Complete': { bg: 'bg-green-100', text: 'text-green-800' },
  'On Hold': { bg: 'bg-red-100', text: 'text-red-800' },
  'Needs to be sustained': { bg: 'bg-pink-100', text: 'text-pink-800' },
};

// Setting Apart interviews use a simpler status set than the general interview list.
export const SETTING_APART_STATUSES = ['Unassigned', 'Assigned', 'Scheduled', 'Complete'];

export const SETTING_APART_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  'Unassigned': { bg: 'bg-gray-100', text: 'text-gray-600' },
  'Assigned': { bg: 'bg-blue-100', text: 'text-blue-800' },
  'Scheduled': { bg: 'bg-orange-100', text: 'text-orange-800' },
  'Complete': { bg: 'bg-green-100', text: 'text-green-800' },
};

export const MEMBER_NEED_TYPES = ['Health', 'Support', 'Mission'];

export const MISSIONARY_STATUSES = [
  '0-Not at this time',
  '1-Considering',
  'Candidate Completing Forms',
  "Ready for Bishop's Action",
  'With the Stake President',
  'With Church Headquarters',
  'Assignment Made',
  'Postponed Mission Start Date',
  'Entered the MTC',
  'Entered the Mission Field',
  'On Leave',
  'Released from Mission Field',
  'Canceled',
];

// Preparing to serve (forms started) but not yet in the MTC — these people are
// listed for prayer in the dashboards' Missionaries panel.
export const MISSIONARY_PRAYER_STATUSES = new Set(MISSIONARY_STATUSES.slice(
  MISSIONARY_STATUSES.indexOf('Candidate Completing Forms'),
  MISSIONARY_STATUSES.indexOf('Entered the MTC'),
));

export const MISSIONARY_TEMPLE_STATUSES = [
  '1-Participating in Temple Prep',
  '2-Bishop recommend interview needed',
  '3-Stake recommend interview needed',
  '4-Reserve Endowment Date',
  '5-Endowed',
];

export const BABY_STATUSES = ['Expecting', 'Born', 'Blessed', 'Recorded'];

export const SPEAKER_TYPES = ['Youth Speaker', 'Adult Speaker'];

// Sundays with no sacrament meeting at all — stored as-is in sacrament_themes.no_meeting.
export const NO_MEETING_TYPES = ['Stake Conference', 'General Conference'];

// The General Handbook's ward organizations (see shared/callingGroups.ts).
export const ORGANIZATIONS: string[] = [...CALLING_GROUPS];

export const SHARE_WITH_OPTIONS = ['Bishopric', 'Ward Council', 'Youth Council'];

export const ORDINANCE_TYPES = ['Baptism', 'Confirmation', 'Deacon', 'Teacher', 'Priest'];

export const ORDINANCE_STATUSES = ['Upcoming', 'Interviewed', 'Sustained', 'Completed', 'Recorded'];

export const ORDINANCE_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  Upcoming: { bg: 'bg-gray-100', text: 'text-gray-700' },
  Interviewed: { bg: 'bg-blue-100', text: 'text-blue-800' },
  Sustained: { bg: 'bg-violet-100', text: 'text-violet-800' },
  Completed: { bg: 'bg-green-100', text: 'text-green-800' },
  Recorded: { bg: 'bg-pink-100', text: 'text-pink-800' },
};
