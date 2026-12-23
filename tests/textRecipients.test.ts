import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memberPhone, needsParent, phoneConflict, planText, smsLink, type TextMember } from '../shared/textRecipients';

const TODAY = '2026-12-22';
const m = (id: number, f: Partial<TextMember>): TextMember => ({ id, first_name: `P${id}`, last_name: 'Sample', active: 1, head_of_house: 'Sample, Pat', ...f });
const dad = m(1, { first_name: 'Pat', household_position: 'Primary Household Contact', birth_date: '1980-01-01', phone: '801-555-0101' });
const mom = m(2, { first_name: 'Jo', household_position: 'Spouse of Head of House', birth_date: '1982-01-01', phone: '801-555-0102' });
const teen = m(3, { first_name: 'Ava', household_position: 'Household Member', birth_date: '2011-05-01', phone: '801-555-0103' });
const child = m(4, { first_name: 'Cole', household_position: 'Household Member', birth_date: '2018-05-01' });

test('needs a parent: under 18, youth until Sep 1 of the year they turn 18, or age unknown', () => {
  assert.equal(needsParent({ birth_date: '2011-05-01' }, TODAY), true);
  assert.equal(needsParent({ birth_date: '2008-03-01' }, '2026-08-31'), true); // 18, still youth
  assert.equal(needsParent({ birth_date: '2008-03-01' }, '2026-09-01'), false);
  assert.equal(needsParent({ birth_date: '1980-01-01' }, TODAY), false);
  assert.equal(needsParent({ birth_date: null }, TODAY), true);
});

test('an adult is texted alone; no number means no Text button', () => {
  const all = [dad, mom, teen, child];
  assert.deepEqual(planText(dad, all, TODAY).recipients.map(r => r.id), [1]);
  assert.equal(planText({ ...dad, phone: null }, all, TODAY).blocked, 'No phone number on file');
});

test('a youth or child is texted with both parents, listed first', () => {
  const all = [teen, mom, dad, child];
  const plan = planText(teen, all, TODAY);
  assert.equal(plan.needsParent, true);
  assert.deepEqual(plan.recipients.map(r => r.id), [1, 2, 3]);
  assert.deepEqual(plan.recipients.map(r => r.isParent), [true, true, false]);
  // A child with no phone: just the parents.
  assert.deepEqual(planText(child, all, TODAY).recipients.map(r => r.id), [1, 2]);
  // A parent without a number is left out; with no parent number there's no button.
  assert.deepEqual(planText(teen, [teen, { ...dad, phone: '' }, mom], TODAY).recipients.map(r => r.id), [2, 3]);
  assert.match(planText(teen, [teen, { ...dad, phone: '' }, { ...mom, phone: '' }], TODAY).blocked || '', /no parent/);
  assert.match(planText({ ...teen, head_of_house: null }, [teen, dad, mom], TODAY).blocked || '', /no parent/);
  // Inactive members and other minors in the household don't count as parents.
  assert.deepEqual(planText(child, [child, { ...dad, active: 0 }, mom, teen], TODAY).recipients.map(r => r.id), [2]);
});

test('the hub admin’s number is used first, and a different LCR number asks the admin to choose', () => {
  assert.equal(memberPhone({ phone: '801-555-0101', manual_phone: '(801) 555-0199' }), '(801) 555-0199');
  assert.equal(memberPhone({ phone: '801-555-0101', manual_phone: '' }), '801-555-0101');
  assert.equal(memberPhone({ phone: '12', manual_phone: null }), '');
  assert.equal(phoneConflict({ phone: '801-555-0101', manual_phone: '801.555.0101' }), false);
  assert.equal(phoneConflict({ phone: '801-555-0101', manual_phone: '801-555-0199' }), true);
  assert.equal(phoneConflict({ phone: '801-555-0101', manual_phone: '801-555-0199', phone_kept_over: '8015550101' }), false);
  assert.equal(phoneConflict({ phone: '801-555-0102', manual_phone: '801-555-0199', phone_kept_over: '8015550101' }), true);
  assert.equal(phoneConflict({ phone: null, manual_phone: '801-555-0199' }), false);
});

test('sms links for iPhone and Android', () => {
  assert.equal(smsLink(['801-555-0101'], 'Hi there', true), 'sms:8015550101&body=Hi%20there');
  assert.equal(smsLink(['801-555-0101', '+1 801 555 0102'], 'Hi', true), 'sms:/open?addresses=8015550101,+18015550102&body=Hi');
  assert.equal(smsLink(['801-555-0101', '801-555-0102'], 'Hi & bye', false), 'sms:8015550101,8015550102?body=Hi%20%26%20bye');
});

test('only hub admins can type in a phone number; nobody can overwrite LCR’s', async () => {
  const { createApi } = await import('./helpers/apiHarness');
  const api = createApi();
  const admin = api.addUser({ role: 'admin', hub: 'both' });
  const member = api.addUser({ hub: 'both' });
  const id = Number(api.DB.raw.prepare("INSERT INTO ward_members (first_name, last_name, active, phone) VALUES ('Dana', 'Sample', 1, '801-555-0101')").run().lastInsertRowid);
  await api.call('PUT', `/api/ward-members/${id}`, { user: member, body: { manual_phone: '801-555-0199', phone: '1' } });
  let row = (await api.call('GET', `/api/ward-members/${id}`, { user: admin })).data;
  assert.equal(row.manual_phone, null);
  assert.equal(row.phone, '801-555-0101');
  await api.call('PUT', `/api/ward-members/${id}`, { user: admin, body: { manual_phone: ' 801-555-0199 ', phone: '1' } });
  row = (await api.call('GET', `/api/ward-members/${id}`, { user: admin })).data;
  assert.equal(row.manual_phone, '801-555-0199');
  assert.equal(row.phone, '801-555-0101');
});

test('the prayer invite is for the next Sunday with a sacrament meeting', async () => {
  const { upcomingMeetingDate } = await import('../shared/textRecipients');
  assert.equal(upcomingMeetingDate([], new Date(2026, 11, 22)), '2026-12-27');
  assert.equal(upcomingMeetingDate([], new Date(2026, 11, 27)), '2026-12-27'); // a Sunday: that day
  assert.equal(upcomingMeetingDate([{ meeting_date: '2026-12-27', no_meeting: 1 }], new Date(2026, 11, 22)), '2027-01-03');
});

test('the prayer invite says today, this coming Sunday, or the date', async () => {
  const { whichMeeting } = await import('../shared/textRecipients');
  assert.equal(whichMeeting('2026-12-27', new Date(2026, 11, 27)), 'today’s sacrament meeting');
  assert.equal(whichMeeting('2026-12-27', new Date(2026, 11, 25)), 'sacrament meeting this coming Sunday, December 27'); // Friday
  assert.equal(whichMeeting('2026-12-27', new Date(2026, 11, 26)), 'sacrament meeting this coming Sunday, December 27'); // Saturday
  assert.equal(whichMeeting('2026-12-27', new Date(2026, 11, 24)), 'our upcoming sacrament meeting on Sunday, December 27'); // Thursday
  // A Saturday before a no-meeting Sunday: the meeting is a week later, so give its date.
  assert.equal(whichMeeting('2027-01-03', new Date(2026, 11, 26)), 'our upcoming sacrament meeting on Sunday, January 3');
});

test('suggested texts: youth asked directly with parents for awareness, or parents asked', async () => {
  const { suggestedMessage } = await import('../shared/textRecipients');
  const all = [teen, mom, dad, child];
  const base = { sender: 'Rich', meeting: 'sacrament meeting this coming Sunday, December 27' };
  const teenPlan = planText(teen, all, TODAY);
  assert.equal(suggestedMessage({ ...base, purpose: 'prayer', recipients: teenPlan.recipients, needsParent: true, memberId: teen.id, memberFirst: 'Ava' }),
    'Hi Ava! It’s Rich from the ward, in case you don’t have my number saved. Would you be willing to give a prayer in sacrament meeting this coming Sunday, December 27? Please let me know. Your parents are included on this text for awareness.');
  // Ava taken off, or a child with no phone: ask the parents.
  const parentsOnly = teenPlan.recipients.filter(r => r.isParent);
  assert.equal(suggestedMessage({ ...base, purpose: 'prayer', recipients: parentsOnly, needsParent: true, memberId: teen.id, memberFirst: 'Ava' }),
    'Hi Pat and Jo! It’s Rich from the ward, in case you don’t have my number saved. Would Ava be willing to give a prayer in sacrament meeting this coming Sunday, December 27? Please let me know.');
  assert.match(suggestedMessage({ ...base, purpose: 'interview', recipients: planText(child, all, TODAY).recipients, needsParent: true, memberId: child.id, memberFirst: 'Cole' }),
    /^Hi Pat and Jo! It’s Rich from the ward, in case you don’t have my number saved\. We'd like to set up a time to meet with Cole\./);
  // An adult is just asked.
  assert.equal(suggestedMessage({ ...base, purpose: 'speaker', recipients: planText(dad, all, TODAY).recipients, needsParent: false, memberId: dad.id, memberFirst: 'Pat' }),
    'Hi Pat! It’s Rich from the ward, in case you don’t have my number saved. Would you be willing to speak in sacrament meeting? Let me know and we can find a Sunday that works.');
});

test('the text opens by saying who it is from, in case they don’t have the number saved', async () => {
  const { opening } = await import('../shared/textRecipients');
  assert.equal(opening(['Pat'], 'Dana Sample'), 'Hi Pat! It’s Dana Sample from the ward, in case you don’t have my number saved.');
  assert.equal(opening(['Pat', 'Jo'], ''), 'Hi Pat and Jo! This is a message from the bishopric.');
  assert.equal(opening(['Pat'], 'Dana Sample', false), 'Hi Pat!');
});
