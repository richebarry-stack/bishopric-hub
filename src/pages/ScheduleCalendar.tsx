import { useState, useMemo, useRef } from 'react';
import { useIsPhone, dayStart, daysFrom } from '../lib/useIsPhone';
import { useNavigate } from 'react-router-dom';
import { useTable } from '../lib/useTable';
import type { ScheduleEntry, ScheduleCalendar as ScheduleCalendarName, TithingDeclarationSlot, WardMember } from '../lib/api';
import { parseCalendars, stringifyCalendars } from '../lib/scheduleCalendars';
import Modal from '../components/Modal';
import MemberNameInput from '../components/MemberNameInput';
import { buildNameIndex, matchMember } from '../lib/nameMatch';
import { displayName } from '../lib/displayName';
import { Input, Textarea, Checkbox } from '../components/FormFields';
import { toast } from '../lib/toast';
import { findReservedSlotOverlap, describeSlot } from '../lib/scheduleOverlap';
import { useConfirm } from '../components/ConfirmDialog';
import CalendarSubscribe from '../components/CalendarSubscribe';
import {
  type RecurrenceFrequency,
  describeRecurrence,
  getNthWeekdayInfo,
  generateRecurrenceDates,
  isLastWeekdayOfMonth,
  firstMonthlyOnOrAfter,
} from '../lib/recurrence';
import {
  type ScheduleEntryKind, datesBetween, entryLastDay, entryWindowOn, isAllDay, isSpanningEntry,
} from '../../shared/scheduleSpan';

const MAX_RECURRENCE_OCCURRENCES = 200;

const ALL_CALENDARS: ScheduleCalendarName[] = ['Bishop', 'First Counselor', 'Second Counselor'];

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINAL_NAMES = ['1st', '2nd', '3rd', '4th', '5th'];

// "Repeats" choices. The presets follow the appointment's date (e.g. "Every month on the
// 2nd Tuesday"); Custom sets every N days/weeks/months, and for months, which weekday.
type RepeatPreset = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly_nth' | 'monthly_last' | 'custom';
type RepeatUnit = 'day' | 'week' | 'month';
interface RepeatState { preset: RepeatPreset; interval: number; unit: RepeatUnit; nth: number | 'last'; weekday: number; until: string }
const NO_REPEAT: RepeatState = { preset: 'none', interval: 1, unit: 'week', nth: 1, weekday: 0, until: '' };

function addMonthsStr(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1 + months, d, 12);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function fmtShort(dateStr: string, withYear = false): string {
  return new Date(dateStr.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });
}

function repeatOptions(date: string): { value: RepeatPreset; label: string }[] {
  const { weekday, nth } = getNthWeekdayInfo(date);
  const day = WEEKDAY_NAMES[weekday];
  const opts: { value: RepeatPreset; label: string }[] = [
    { value: 'none', label: 'Does not repeat' },
    { value: 'daily', label: 'Every day' },
    { value: 'weekly', label: `Every week on ${day}` },
    { value: 'biweekly', label: `Every other week on ${day}` },
  ];
  if (nth <= 4) opts.push({ value: 'monthly_nth', label: `Every month on the ${ORDINAL_NAMES[nth - 1]} ${day}` });
  if (isLastWeekdayOfMonth(date)) opts.push({ value: 'monthly_last', label: `Every month on the last ${day}` });
  opts.push({ value: 'custom', label: 'Custom…' });
  return opts;
}

/** The series a Repeats choice makes: its pattern and the date of the first appointment. */
function repeatRule(date: string, r: RepeatState): { frequency: RecurrenceFrequency; interval: number; first: string } | null {
  if (r.preset === 'none' || !date) return null;
  const last = isLastWeekdayOfMonth(date);
  const { nth } = getNthWeekdayInfo(date);
  switch (r.preset) {
    case 'daily': return { frequency: 'daily', interval: 1, first: date };
    case 'weekly': return { frequency: 'weekly', interval: 1, first: date };
    case 'biweekly': return { frequency: 'weekly', interval: 2, first: date };
    // If the date changed after the choice was made, use whichever monthly option fits it.
    case 'monthly_nth': return { frequency: nth <= 4 ? 'monthly_nth_weekday' : 'monthly_last_weekday', interval: 1, first: date };
    case 'monthly_last': return { frequency: last ? 'monthly_last_weekday' : 'monthly_nth_weekday', interval: 1, first: date };
    case 'custom':
      if (r.unit === 'day') return { frequency: 'daily', interval: r.interval, first: date };
      if (r.unit === 'week') return { frequency: 'weekly', interval: r.interval, first: date };
      return {
        frequency: r.nth === 'last' ? 'monthly_last_weekday' : 'monthly_nth_weekday',
        interval: r.interval,
        first: firstMonthlyOnOrAfter(date, r.weekday, r.nth),
      };
  }
}

function buildSlots(): string[] {
  const slots: string[] = [];
  for (let h = 6; h <= 21; h++) {
    for (let m = 0; m < 60; m += 15) {
      if (h === 21 && m > 45) break;
      slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return slots;
}

const TIME_SLOTS = buildSlots();

// Fixed height of one 15-minute row. The calendar always shows its full
// 6 AM–10 PM range (the page scrolls, not the calendar), and every row is
// exactly this tall so an appointment block of N slots is N * ROW_HEIGHT.
const ROW_HEIGHT = 20;
// Grid lines are inset shadows rather than borders: a border adds height to
// its row, which made blocks spanning hour lines come out a little short.
const HOUR_LINE = 'inset 0 1px 0 #e5e7eb';
const QUARTER_LINE = 'inset 0 1px 0 #f3f4f6';
// "Unavailable" entries (hub suggestion #45) are gray and striped so they read as
// blocked-out time rather than an appointment.
const UNAVAILABLE_BG = 'repeating-linear-gradient(45deg, #6b7280, #6b7280 6px, #9ca3af 6px, #9ca3af 12px)';

function formatTime12(t: string): string {
  const [hh, mm] = t.split(':').map(Number);
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${ampm}`;
}

function slotIndex(t: string): number {
  return TIME_SLOTS.indexOf(t);
}

function addWeeks(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n * 7);
  return r;
}

function startOfWeek(d: Date): Date {
  const r = new Date(d);
  r.setDate(r.getDate() - r.getDay());
  return r;
}

// On a Saturday, the current Sun-Sat week is the one that's ending — default to
// next week instead so planning for tomorrow's Sunday doesn't require navigating forward.
function defaultWeekStart(): Date {
  const now = new Date();
  return now.getDay() === 6 ? startOfWeek(addWeeks(now, 1)) : startOfWeek(now);
}

function toKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface FormState {
  id?: number;
  date: string;
  start_time: string;
  end_time: string;
  title: string;
  notes: string;
  calendars: ScheduleCalendarName[];
  kind: ScheduleEntryKind;
  /** Optional "With" person, as typed or picked from the ward list. */
  with_name: string;
  all_day: boolean;
  /** Last day for a multi-day entry; '' = same day. */
  end_date: string;
  recurrence_id?: string | null;
  recurrence_frequency?: RecurrenceFrequency | null;
  recurrence_interval?: number | null;
  recurrence_end_date?: string | null;
}

interface DragState {
  entryId: number;
  type: 'move' | 'resize';
  offsetSlots: number;
  previewDate: string;
  previewStartIdx: number;
  previewEndIdx: number;
}

interface ActiveDrag {
  entryId: number;
  type: 'move' | 'resize';
  offsetSlots: number;
  startX: number;
  startY: number;
  didMove: boolean;
  entry: ScheduleEntry;
  previewDate: string;
  previewStartIdx: number;
  previewEndIdx: number;
}

export default function ScheduleCalendar({ availableCalendars, title, subtitle }: {
  availableCalendars: ScheduleCalendarName[];
  title: string;
  subtitle: string;
}) {
  const { rows: allRows, isLoading, create, update, remove } = useTable<ScheduleEntry>('schedule-entries');
  // Every tithing declaration slot — open or reserved — sets aside time on the Bishop's
  // calendar, so all of them show as a read-only overlay on his calendar tab.
  const { rows: tithingRows } = useTable<TithingDeclarationSlot>('tithing-declarations');
  // The optional "With" person is a ward member; Youth Interviews sync from it.
  const { rows: wardMembers } = useTable<WardMember>('ward-members');
  const memberById = useMemo(() => new Map(wardMembers.map(m => [m.id, m])), [wardMembers]);
  const memberIndex = useMemo(() => buildNameIndex(wardMembers), [wardMembers]);
  const withLabel = (e: ScheduleEntry) => {
    const m = e.ward_member_id ? memberById.get(e.ward_member_id) : undefined;
    return m ? displayName(m) : '';
  };
  const [activeTab, setActiveTab] = useState<ScheduleCalendarName>(availableCalendars[0]);
  const rows = useMemo(() => allRows.filter(r => parseCalendars(r.calendars).includes(activeTab)), [allRows, activeTab]);
  const tithingEntriesByDate = useMemo(() => {
    const map = new Map<string, TithingDeclarationSlot[]>();
    if (activeTab !== 'Bishop') return map;
    for (const e of tithingRows) {
      const key = e.date.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return map;
  }, [tithingRows, activeTab]);
  // A Bishop appointment may cover an OPEN tithing slot (which then drops off the
  // public reservation page) but never a reserved one. Shows why and returns true
  // when blocked.
  // `span` carries all-day / multi-day settings; each date in `dates` is a first day.
  const blockedByTithing = (
    calendars: ScheduleCalendarName[], dates: string[], start: string, end: string,
    span: { all_day?: boolean; end_date?: string } = {},
  ): boolean => {
    if (!calendars.includes('Bishop')) return false;
    for (const d of dates) {
      const entry = { date: d, start_time: start, end_time: end, all_day: span.all_day ? 1 : 0, end_date: span.end_date || null };
      for (const day of datesBetween(d, entryLastDay(entry))) {
        const w = entryWindowOn(entry, day);
        const slot = w && findReservedSlotOverlap(tithingRows, day, w.start, w.end);
        if (slot) {
          toast.error(`That time overlaps ${describeSlot(slot)}. Pick another time, or move or unreserve that slot on the Tithing Declaration page first.`);
          return true;
        }
      }
    }
    return false;
  };
  const [weekStart, setWeekStart] = useState(() => defaultWeekStart());
  const [editing, setEditing] = useState<FormState | null>(null);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [repeat, setRepeat] = useState<RepeatState>(NO_REPEAT);
  const [saving, setSaving] = useState(false);
  const [monthPicker, setMonthPicker] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);

  const rowHeight = ROW_HEIGHT;

  const todayKey = toKey(new Date());
  // Phones show 1 or 3 days at a time instead of a 7-day grid that won't fit.
  const isPhone = useIsPhone();
  const [phoneDays, setPhoneDays] = useState<1 | 3>(3);
  const [phoneStart, setPhoneStart] = useState(() => dayStart(weekStart.getTime() > Date.now() ? weekStart : new Date()));
  const weekDays = useMemo(() => (isPhone ? daysFrom(phoneStart, phoneDays) : getWeekDays(weekStart)), [isPhone, phoneStart, phoneDays, weekStart]);

  // All-day and multi-day entries go in the row above the time grid, on each day they cover.
  const spanningByDate = useMemo(() => {
    const map = new Map<string, ScheduleEntry[]>();
    const first = toKey(weekDays[0]);
    const last = toKey(weekDays[weekDays.length - 1]);
    for (const e of rows) {
      if (!isSpanningEntry(e)) continue;
      const from = e.date.slice(0, 10) > first ? e.date.slice(0, 10) : first;
      const to = entryLastDay(e) < last ? entryLastDay(e) : last;
      if (from > to) continue;
      for (const key of datesBetween(from, to)) {
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(e);
      }
    }
    for (const list of map.values()) list.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
    return map;
  }, [rows, weekDays]);

  const { entriesByDate, conflictedIds } = useMemo(() => {
    const map = new Map<string, ScheduleEntry[]>();
    for (const e of rows) {
      if (isSpanningEntry(e)) continue;
      const key = e.date.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    const conflicts = new Set<number>();
    for (const dayEntries of map.values()) {
      for (let i = 0; i < dayEntries.length; i++) {
        for (let j = i + 1; j < dayEntries.length; j++) {
          const a = dayEntries[i], b = dayEntries[j];
          const aStart = slotIndex(a.start_time), aEnd = slotIndex(a.end_time);
          const bStart = slotIndex(b.start_time), bEnd = slotIndex(b.end_time);
          if (aStart < bEnd && aEnd > bStart) {
            conflicts.add(a.id);
            conflicts.add(b.id);
          }
        }
      }
    }
    return { entriesByDate: map, conflictedIds: conflicts };
  }, [rows]);

  const beginDrag = (
    _captureEl: HTMLElement,
    pointerId: number,
    entry: ScheduleEntry,
    type: 'move' | 'resize',
    offsetSlots: number,
    startX: number,
    startY: number,
  ) => {
    // NOTE: deliberately NOT using setPointerCapture. The captured element gets
    // pointer-events:none on the next render (so elementFromPoint can hit the TD cells),
    // and the spec releases pointer capture + fires pointercancel when that happens,
    // which would instantly abort the drag. Window capture-phase listeners work regardless.
    const startIdx = slotIndex(entry.start_time);
    const drag: ActiveDrag = {
      entryId: entry.id, type, offsetSlots, startX, startY,
      didMove: false, entry,
      previewDate: entry.date.slice(0, 10),
      previewStartIdx: startIdx,
      previewEndIdx: slotIndex(entry.end_time),
    };
    dragRef.current = drag;
    setDragState({ entryId: drag.entryId, type, offsetSlots, previewDate: drag.previewDate, previewStartIdx: drag.previewStartIdx, previewEndIdx: drag.previewEndIdx });

    // Window-level capture listeners — fire before any element handler, bypass pointer-events:none
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const d = dragRef.current;
      if (!d) return;
      if (Math.abs(e.clientX - startX) < 6 && Math.abs(e.clientY - startY) < 6) return;
      d.didMove = true;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el) return;
      const td = (el as HTMLElement).closest('[data-sc-si]') as HTMLElement | null;
      if (!td) return;
      const si = Number(td.dataset.scSi);
      const date = td.dataset.scDate;
      if (!date) return;
      if (d.type === 'move') {
        const duration = slotIndex(d.entry.end_time) - startIdx;
        const newStart = Math.max(0, si - d.offsetSlots);
        const newEnd = Math.min(TIME_SLOTS.length - 1, newStart + duration);
        d.previewDate = date; d.previewStartIdx = newStart; d.previewEndIdx = newEnd;
      } else {
        d.previewEndIdx = Math.min(Math.max(startIdx + 1, si + 1), TIME_SLOTS.length - 1);
      }
      setDragState({ entryId: d.entryId, type: d.type, offsetSlots: d.offsetSlots, previewDate: d.previewDate, previewStartIdx: d.previewStartIdx, previewEndIdx: d.previewEndIdx });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
    };

    const onUp = async (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      cleanup();
      const d = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!d) return;
      if (!d.didMove) {
        openEditor(entry);
      } else {
        const newStart = TIME_SLOTS[d.previewStartIdx];
        const newEnd = TIME_SLOTS[Math.min(d.previewEndIdx, TIME_SLOTS.length - 1)];
        const newDate = d.previewDate;
        if (newStart !== entry.start_time || newEnd !== entry.end_time || newDate !== entry.date.slice(0, 10)) {
          if (blockedByTithing(parseCalendars(entry.calendars), [newDate], newStart, newEnd)) return;
          await update(entry.id, { date: newDate, start_time: newStart, end_time: newEnd, title: entry.title, notes: entry.notes || '' });
        }
      }
    };

    const onCancel = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      cleanup();
      dragRef.current = null;
      setDragState(null);
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
  };

  const resetRepeatState = () => setRepeat(NO_REPEAT);

  // The series the current Repeats choice would create, for the preview line and Save.
  const repeatPlan = useMemo(() => {
    if (!editing || editing.id) return null;
    const rule = repeatRule(editing.date, repeat);
    if (!rule) return null;
    if (!repeat.until) return { rule, dates: [] as string[], tooMany: false };
    const more = generateRecurrenceDates(rule.first, repeat.until, rule.frequency, rule.interval, MAX_RECURRENCE_OCCURRENCES);
    const dates = rule.first <= repeat.until ? [rule.first, ...more] : [];
    const tooMany = more.length === MAX_RECURRENCE_OCCURRENCES && more[more.length - 1] < repeat.until;
    return { rule, dates, tooMany };
  }, [editing, repeat]);

  const chooseRepeat = (preset: RepeatPreset) => {
    if (!editing) return;
    const { weekday, nth } = getNthWeekdayInfo(editing.date);
    setRepeat(r => ({
      ...r,
      preset,
      until: preset === 'none' ? r.until : r.until || addMonthsStr(editing.date, 3),
      ...(preset === 'custom' && r.preset !== 'custom'
        ? { interval: 1, unit: 'week' as RepeatUnit, weekday, nth: nth <= 4 ? nth : ('last' as const) }
        : {}),
    }));
  };

  const handleSlotClick = (date: string, time: string) => {
    if (dragState) return;
    const si = slotIndex(time);
    const endIdx = Math.min(si + 1, TIME_SLOTS.length - 1);
    resetRepeatState();
    setEditing({ date, start_time: time, end_time: TIME_SLOTS[endIdx], title: '', notes: '', calendars: [activeTab], kind: 'appointment', all_day: false, end_date: '', with_name: '' });
  };

  // Clicking an empty spot in the all-day row starts an all-day entry on that day.
  const handleAllDayClick = (date: string) => {
    if (dragState) return;
    resetRepeatState();
    setEditing({ date, start_time: '09:00', end_time: '10:00', title: '', notes: '', calendars: [activeTab], kind: 'appointment', all_day: true, end_date: '', with_name: '' });
  };

  const openEditor = (entry: ScheduleEntry) => {
    setEditing({
      id: entry.id, date: entry.date.slice(0, 10), start_time: entry.start_time, end_time: entry.end_time,
      title: entry.title, notes: entry.notes || '', calendars: parseCalendars(entry.calendars),
      kind: entry.kind === 'unavailable' ? 'unavailable' : 'appointment',
      all_day: isAllDay(entry),
      end_date: entryLastDay(entry) > entry.date.slice(0, 10) ? entryLastDay(entry) : '',
      with_name: withLabel(entry),
      recurrence_id: entry.recurrence_id, recurrence_frequency: entry.recurrence_frequency,
      recurrence_interval: entry.recurrence_interval, recurrence_end_date: entry.recurrence_end_date,
    });
  };

  // The ward member id for the "With" field: null when blank, undefined when the
  // typed name isn't on the ward list (shows an error instead of saving).
  const resolveWith = (name: string): number | null | undefined => {
    if (!name.trim()) return null;
    return matchMember(memberIndex, name)?.id;
  };

  const handleSave = async () => {
    if (!editing || !editing.title.trim() || editing.calendars.length === 0) return;
    const withId = resolveWith(editing.with_name);
    if (withId === undefined) { toast.error('Pick the With person from the ward list, or clear the field.'); return; }
    const multiDay = !!editing.end_date && editing.end_date > editing.date;
    if (editing.end_date && editing.end_date < editing.date) { toast.error('The End date is before the start date.'); return; }
    if (!editing.all_day && !multiDay && slotIndex(editing.end_time) <= slotIndex(editing.start_time)) {
      toast.error('The End time must be after the Start time.'); return;
    }
    const data: Record<string, unknown> = {
      date: editing.date, start_time: editing.start_time, end_time: editing.end_time,
      title: editing.title, notes: editing.notes, calendars: stringifyCalendars(editing.calendars),
      kind: editing.kind, all_day: editing.all_day ? 1 : 0, end_date: multiDay ? editing.end_date : null,
      ward_member_id: withId,
    };
    const span = { all_day: editing.all_day, end_date: multiDay ? editing.end_date : '' };
    const plan = editing.id || multiDay ? null : repeatPlan;
    if (plan) {
      if (!repeat.until) { toast.error('Pick an Until date for the repeating appointment.'); return; }
      if (plan.dates.length === 0) { toast.error('The Until date is before the first appointment.'); return; }
    }
    if (blockedByTithing(editing.calendars, plan ? plan.dates : [editing.date], editing.start_time, editing.end_time, span)) return;
    setSaving(true);
    try {
      if (editing.id) {
        await update(editing.id, data);
      } else if (plan) {
        if (plan.tooMany) {
          toast.error(`That would create more than ${MAX_RECURRENCE_OCCURRENCES} appointments — pick an earlier Until date or repeat less often.`);
          return;
        }
        const recurrenceFields = {
          recurrence_id: crypto.randomUUID(), recurrence_frequency: plan.rule.frequency,
          recurrence_interval: plan.rule.interval, recurrence_end_date: repeat.until,
        };
        for (const date of plan.dates) {
          await create({ ...data, date, ...recurrenceFields }, { silent: true });
        }
        toast.success(`Saved ${plan.dates.length} appointments`);
      } else {
        await create(data);
      }
      setEditing(null);
      resetRepeatState();
    } finally {
      setSaving(false);
    }
  };

  // Saves this occurrence normally, then copies its title/notes/times/calendars (not date or
  // recurrence metadata) to every sibling occurrence dated on or after it.
  const handleSaveToFutureSeries = async () => {
    if (!editing?.id || !editing.recurrence_id) return;
    const withId = resolveWith(editing.with_name);
    if (withId === undefined) { toast.error('Pick the With person from the ward list, or clear the field.'); return; }
    const futureSiblings = rows.filter(r =>
      r.recurrence_id === editing.recurrence_id && r.id !== editing.id && r.date.slice(0, 10) >= editing.date
    );
    // Repeating series are always one day long, so only the All day setting carries over.
    if (editing.end_date && editing.end_date !== editing.date) { toast.error('A repeating appointment can only be one day long. Clear the End date to save the series.'); return; }
    if (!editing.all_day && slotIndex(editing.end_time) <= slotIndex(editing.start_time)) { toast.error('The End time must be after the Start time.'); return; }
    if (blockedByTithing(editing.calendars, [editing.date, ...futureSiblings.map(r => r.date)], editing.start_time, editing.end_time, { all_day: editing.all_day })) return;
    setSaving(true);
    try {
      const data: Record<string, unknown> = {
        date: editing.date, start_time: editing.start_time, end_time: editing.end_time,
        title: editing.title, notes: editing.notes, calendars: stringifyCalendars(editing.calendars),
        kind: editing.kind, all_day: editing.all_day ? 1 : 0, end_date: null, ward_member_id: withId,
      };
      await update(editing.id, data, { silent: true });

      const contentData = {
        start_time: editing.start_time, end_time: editing.end_time, title: editing.title, notes: editing.notes,
        calendars: stringifyCalendars(editing.calendars), kind: editing.kind, all_day: editing.all_day ? 1 : 0,
        ward_member_id: withId,
      };
      for (const sibling of futureSiblings) {
        await update(sibling.id, contentData, { silent: true });
      }
      toast.success(`Saved ${futureSiblings.length + 1} appointments`);
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing?.id) return;
    if (!await confirm({ message: `Delete "${editing.title}"?` })) return;
    await remove(editing.id);
    setEditing(null);
  };

  // Lets an appointment be deleted directly from the calendar grid (hover icon) without
  // opening the full editor first.
  const handleQuickDelete = async (entry: ScheduleEntry) => {
    if (!await confirm({ message: `Delete "${entry.title}"?` })) return;
    await remove(entry.id);
  };

  // Deletes this occurrence and every sibling dated on or after it, leaving past occurrences intact.
  const handleDeleteFuture = async () => {
    if (!editing?.id || !editing.recurrence_id) return;
    const toDelete = rows.filter(r => r.recurrence_id === editing.recurrence_id && r.date.slice(0, 10) >= editing.date);
    if (!await confirm({ message: `Delete "${editing.title}" and ${toDelete.length - 1} future occurrence(s)? Past occurrences are kept.` })) return;
    for (const r of toDelete) {
      await remove(r.id);
    }
    setEditing(null);
  };

  const shiftPhone = (n: number) => setPhoneStart(d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  const goToday = () => { setWeekStart(defaultWeekStart()); setPhoneStart(dayStart(new Date())); };
  const goPrev = () => (isPhone ? shiftPhone(-phoneDays) : setWeekStart(w => startOfWeek(addWeeks(w, -1))));
  const goNext = () => (isPhone ? shiftPhone(phoneDays) : setWeekStart(w => startOfWeek(addWeeks(w, 1))));

  const jumpToMonth = (year: number, month: number) => {
    const d = new Date(year, month, 1);
    setWeekStart(startOfWeek(d));
    setPhoneStart(d);
    setMonthPicker(false);
  };

  const pickerYear = weekStart.getFullYear();
  const [pickerYearView, setPickerYearView] = useState(pickerYear);

  const weekLabel = (() => {
    const first = weekDays[0];
    const last = weekDays[weekDays.length - 1];
    if (first.getMonth() === last.getMonth())
      return `${MONTH_NAMES[first.getMonth()]} ${first.getDate()}–${last.getDate()}, ${first.getFullYear()}`;
    if (first.getFullYear() === last.getFullYear())
      return `${MONTH_NAMES[first.getMonth()]} ${first.getDate()} – ${MONTH_NAMES[last.getMonth()]} ${last.getDate()}, ${first.getFullYear()}`;
    return `${MONTH_NAMES[first.getMonth()]} ${first.getDate()}, ${first.getFullYear()} – ${MONTH_NAMES[last.getMonth()]} ${last.getDate()}, ${last.getFullYear()}`;
  })();

  const timeOptions = TIME_SLOTS.map(t => ({ value: t, label: formatTime12(t) }));

  const toggleEditingCalendar = (cal: ScheduleCalendarName, checked: boolean) => {
    setEditing(prev => {
      if (!prev) return prev;
      const next = checked ? [...prev.calendars, cal] : prev.calendars.filter(c => c !== cal);
      return { ...prev, calendars: next };
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <CalendarSubscribe />
          {isPhone && (
            <div className="inline-flex rounded-md border border-gray-300 overflow-hidden" role="group" aria-label="Days shown">
              {([1, 3] as const).map(n => (
                <button key={n} type="button" onClick={() => setPhoneDays(n)} aria-pressed={phoneDays === n}
                  className={`px-2.5 py-1.5 text-sm ${phoneDays === n ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-50'}`}>
                  {n === 1 ? 'Day' : '3 days'}
                </button>
              ))}
            </div>
          )}
          <button onClick={goToday} className="border border-gray-300 text-gray-700 px-3 py-1.5 rounded-md text-sm hover:bg-gray-50">Today</button>
          <button onClick={goPrev} className="border border-gray-300 text-gray-700 px-2 py-1.5 rounded-md text-sm hover:bg-gray-50">‹</button>
          <button onClick={goNext} className="border border-gray-300 text-gray-700 px-2 py-1.5 rounded-md text-sm hover:bg-gray-50">›</button>
          <div className="relative">
            <button onClick={() => { setPickerYearView(weekStart.getFullYear()); setMonthPicker(!monthPicker); }}
              className="font-semibold text-gray-800 text-sm px-2 py-1.5 hover:bg-gray-100 rounded-md sm:min-w-[220px] text-center">
              {weekLabel}
            </button>
            {monthPicker && (
              <div className="absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-50 p-3 w-64">
                <div className="flex items-center justify-between mb-2">
                  <button onClick={() => setPickerYearView(y => y - 1)} className="text-gray-500 hover:text-gray-800 px-1">‹</button>
                  <span className="font-semibold text-gray-800">{pickerYearView}</span>
                  <button onClick={() => setPickerYearView(y => y + 1)} className="text-gray-500 hover:text-gray-800 px-1">›</button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {MONTH_NAMES.map((m, i) => (
                    <button key={m} onClick={() => jumpToMonth(pickerYearView, i)}
                      className={`px-2 py-1.5 rounded text-sm hover:bg-blue-50 hover:text-blue-700 ${
                        pickerYearView === new Date().getFullYear() && i === new Date().getMonth()
                          ? 'bg-blue-100 text-blue-700 font-medium' : 'text-gray-700'
                      }`}>{m}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-3">
        {subtitle}
        {' '}
        <span className="inline-block align-middle w-3 h-3 rounded-sm mr-1" style={{ background: UNAVAILABLE_BG }} />
        gray striped entries are Unavailable time. All-day and multi-day entries show in the row above the times.
        {activeTab === 'Bishop' && tithingRows.length > 0 && (
          <>
            {' '}
            <span className="inline-block align-middle w-3 h-3 rounded-sm mr-1" style={{ background: 'repeating-linear-gradient(45deg, rgba(217,119,6,0.6), rgba(217,119,6,0.6) 2px, rgba(217,119,6,0.3) 2px, rgba(217,119,6,0.3) 4px)' }} />
            hatched areas are Tithing Declaration slots. Click an open one to book that time for an appointment — the slot then stops showing on the public sign-up page. Reserved ones can't be booked over; click one to open the Tithing Declaration page.
          </>
        )}
      </p>

      {availableCalendars.length > 1 && (
        <div className="flex gap-1 mb-4 border-b border-gray-200">
          {availableCalendars.map(cal => (
            <button key={cal} onClick={() => setActiveTab(cal)}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
                activeTab === cal ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}>
              {cal}
            </button>
          ))}
        </div>
      )}

      {isLoading ? <p className="text-gray-400 text-sm">Loading...</p> : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto xl:overflow-visible"
          style={{
            cursor: dragState?.type === 'move' ? 'grabbing' : dragState?.type === 'resize' ? 's-resize' : 'default',
          }}>
          <table className="w-full border-collapse text-xs" style={{ minWidth: isPhone ? undefined : 800 }}>
            <thead className="sticky top-0 z-[15]">
              <tr className="bg-gray-50">
                <th className="w-16 px-2 py-2 text-right text-gray-500 font-medium border-r border-gray-200 shadow-[inset_0_-1px_0_#e5e7eb] sticky left-0 bg-gray-50 z-20"></th>
                {weekDays.map(d => {
                  const key = toKey(d);
                  const isToday = key === todayKey;
                  return (
                    <th key={key} className={`px-2 py-2 text-center font-medium border-r border-gray-200 shadow-[inset_0_-1px_0_#e5e7eb] ${isToday ? 'bg-blue-50 text-blue-700' : 'text-gray-700'}`}>
                      <div>{DAY_NAMES[d.getDay()]}</div>
                      <div className={`text-lg ${isToday ? 'bg-blue-600 text-white rounded-full w-8 h-8 flex items-center justify-center mx-auto' : ''}`}>
                        {d.getDate()}
                      </div>
                    </th>
                  );
                })}
              </tr>
              <tr className="bg-white">
                <th className="w-16 px-2 py-1 text-right text-gray-400 font-normal border-r border-gray-200 shadow-[inset_0_-1px_0_#e5e7eb] sticky left-0 bg-white z-20 whitespace-nowrap" style={{ fontSize: 11 }}>
                  All day
                </th>
                {weekDays.map(d => {
                  const key = toKey(d);
                  const dayEntries = spanningByDate.get(key) || [];
                  return (
                    <td key={key}
                      className={`px-0.5 py-0.5 align-top border-r border-gray-100 shadow-[inset_0_-1px_0_#e5e7eb] bg-white ${dragState ? '' : 'cursor-pointer hover:bg-blue-50/50'}`}
                      style={{ minHeight: 24, height: 24 }}
                      title="Click to add an all-day entry"
                      onClick={() => handleAllDayClick(key)}>
                      {dayEntries.map(entry => {
                        const unavailable = entry.kind === 'unavailable';
                        const first = entry.date.slice(0, 10);
                        const last = entryLastDay(entry);
                        const when = isAllDay(entry)
                          ? (first === last ? 'All day' : `${fmtShort(first)} – ${fmtShort(last)}`)
                          : `${fmtShort(first)} ${formatTime12(entry.start_time)} – ${fmtShort(last)} ${formatTime12(entry.end_time)}`;
                        return (
                          <button key={entry.id} type="button"
                            title={`${unavailable ? 'Unavailable: ' : ''}${entry.title} (${when})`}
                            onClick={e => { e.stopPropagation(); openEditor(entry); }}
                            className={`block w-full text-left truncate rounded px-1 py-0.5 mb-0.5 font-medium text-white ${unavailable ? '' : 'bg-blue-500 hover:bg-blue-600'}`}
                            style={unavailable ? { background: UNAVAILABLE_BG } : undefined}>
                            {key !== first && '… '}{entry.title}{key !== last && ' …'}
                          </button>
                        );
                      })}
                    </td>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {TIME_SLOTS.map((slot, si) => {
                const isHour = slot.endsWith(':00');
                return (
                  <tr key={slot}>
                    <td className="px-2 py-0 text-right text-gray-400 font-mono border-r border-gray-200 sticky left-0 bg-white z-10 overflow-hidden whitespace-nowrap"
                      style={{ height: rowHeight, lineHeight: `${rowHeight}px`, fontSize: 11, boxShadow: isHour ? HOUR_LINE : undefined }}>
                      {isHour ? formatTime12(slot) : ''}
                    </td>
                    {weekDays.map(d => {
                      const dayKey = toKey(d);
                      const dayEntries = entriesByDate.get(dayKey) || [];
                      const startingHere = dayEntries.filter(e => e.start_time === slot);
                      const occupiedBy = dayEntries.find(e => {
                        const eStart = slotIndex(e.start_time);
                        const eEnd = slotIndex(e.end_time);
                        return si > eStart && si < eEnd;
                      });

                      const isPreviewHere = dragState?.type === 'move'
                        && dragState.previewDate === dayKey
                        && dragState.previewStartIdx === si;

                      const tithingStartingHere = (tithingEntriesByDate.get(dayKey) || []).filter(e => e.start_time === slot);

                      return (
                        <td
                          key={dayKey}
                          data-sc-date={dayKey}
                          data-sc-si={String(si)}
                          className={`border-r border-gray-100 relative
                            ${dayKey === todayKey ? 'bg-blue-50/30' : ''}
                            ${!dragState && !occupiedBy && startingHere.length === 0 ? 'cursor-pointer hover:bg-blue-50/50' : ''}`}
                          style={{ height: rowHeight, padding: 0, boxShadow: isHour ? HOUR_LINE : QUARTER_LINE }}
                          onClick={() => {
                            if (dragState || occupiedBy) return;
                            // A near-miss click that lands on the cell rather than the (sometimes tiny,
                            // e.g. 15-minute) entry box should still open that entry, not silently do
                            // nothing or create a stray duplicate appointment in the same slot.
                            if (startingHere.length === 1) openEditor(startingHere[0]);
                            else if (startingHere.length === 0) handleSlotClick(dayKey, slot);
                          }}
                        >
                          {tithingStartingHere.map(entry => {
                            const startIdx = slotIndex(entry.start_time);
                            const endIdx = slotIndex(entry.end_time);
                            const span = Math.max(1, endIdx - startIdx);
                            // Open slots let clicks through to the cell, so the Bishop can book
                            // that time directly (the slot then drops off the public page).
                            // Reserved slots can't be booked over, so they link to the tithing page.
                            const reserved = !!entry.reserved_by;
                            return (
                              <div
                                key={`tithing-${entry.id}`}
                                role={reserved ? 'link' : undefined}
                                className={`absolute rounded overflow-hidden select-none px-1 py-0.5 text-amber-900 font-medium ${reserved ? 'cursor-pointer hover:ring-1 hover:ring-amber-600' : ''}`}
                                style={{
                                  top: 0,
                                  height: span * rowHeight,
                                  left: '1px',
                                  width: 'calc(100% - 2px)',
                                  zIndex: 1,
                                  lineHeight: '1.2',
                                  // Let drags (and clicks on open slots) pass through to the cells underneath.
                                  pointerEvents: dragState || !reserved ? 'none' : 'auto',
                                  background: 'repeating-linear-gradient(45deg, rgba(217,119,6,0.3), rgba(217,119,6,0.3) 4px, rgba(217,119,6,0.15) 4px, rgba(217,119,6,0.15) 8px)',
                                }}
                                title={reserved
                                  ? `Tithing Declaration: Reserved — ${entry.reserved_by} — ${entry.location} (click to open Tithing Declaration)`
                                  : undefined}
                                onClick={reserved ? e => { e.stopPropagation(); navigate(`/tithing-declarations?date=${dayKey}`); } : undefined}
                              >
                                <span className="truncate block">Tithing: {entry.reserved_by || 'Open'}</span>
                              </div>
                            );
                          })}
                          {startingHere.map((entry, entryIdx) => {
                            const isBeingMoved = dragState?.type === 'move' && dragState.entryId === entry.id;
                            const isBeingResized = dragState?.type === 'resize' && dragState.entryId === entry.id;
                            const startIdx = slotIndex(entry.start_time);
                            const endIdx = isBeingResized ? (dragState?.previewEndIdx ?? slotIndex(entry.end_time)) : slotIndex(entry.end_time);
                            const span = Math.max(1, endIdx - startIdx);
                            const conflict = conflictedIds.has(entry.id);
                            const unavailable = entry.kind === 'unavailable';
                            // Entries sharing an exact start time would otherwise stack fully on top of
                            // one another, leaving all but the topmost unreachable — split the width instead.
                            const laneCount = startingHere.length;
                            const laneWidth = 100 / laneCount;

                            return (
                              <div
                                key={entry.id}
                                className={`group absolute text-white rounded px-1 py-0.5 overflow-hidden shadow-sm select-none
                                  ${conflict ? 'bg-red-500' : unavailable ? '' : 'bg-blue-500'}`}
                                style={{
                                  ...(unavailable && !conflict ? { background: UNAVAILABLE_BG } : {}),
                                  top: 0,
                                  height: span * rowHeight,
                                  left: laneCount > 1 ? `calc(${entryIdx * laneWidth}% + 1px)` : '1px',
                                  width: laneCount > 1 ? `calc(${laneWidth}% - 2px)` : 'calc(100% - 2px)',
                                  lineHeight: '1.2',
                                  touchAction: 'none',
                                  opacity: isBeingMoved ? 0.25 : 1,
                                  // All entries get pointer-events:none during any drag so elementFromPoint hits the TD cells
                                  pointerEvents: dragState ? 'none' : 'auto',
                                  cursor: dragState ? 'grabbing' : 'grab',
                                  zIndex: isBeingMoved ? 1 : 5,
                                }}
                                title={withLabel(entry) ? `${entry.title} — with ${withLabel(entry)}` : entry.title}
                                onPointerDown={e => {
                                  if (dragRef.current) return;
                                  e.preventDefault();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const offsetSlots = Math.floor((e.clientY - rect.top) / rowHeight);
                                  beginDrag(e.currentTarget, e.pointerId, entry, 'move', offsetSlots, e.clientX, e.clientY);
                                }}
                              >
                                <button
                                  type="button"
                                  title="Delete"
                                  className="absolute top-0 right-0 w-4 h-4 flex items-center justify-center
                                    text-white/70 hover:text-white hover:bg-black/20 rounded-bl opacity-0 group-hover:opacity-100 z-10"
                                  onPointerDown={e => e.stopPropagation()}
                                  onClick={e => { e.stopPropagation(); handleQuickDelete(entry); }}
                                >
                                  ×
                                </button>
                                <div className="font-medium truncate pr-3">{unavailable && 'Unavailable: '}{entry.title}</div>
                                {span > 2 && (
                                  <div className={`truncate text-xs ${conflict ? 'text-red-100' : unavailable ? 'text-gray-100' : 'text-blue-100'}`}>
                                    {formatTime12(entry.start_time)}–{formatTime12(entry.end_time)}
                                  </div>
                                )}
                                {/* Resize handle */}
                                <div
                                  className="absolute bottom-0 left-0 right-0 h-2 flex items-center justify-center"
                                  style={{ cursor: 'ns-resize', touchAction: 'none' }}
                                  onPointerDown={e => {
                                    if (dragRef.current) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    const entryEl = e.currentTarget.parentElement as HTMLElement;
                                    beginDrag(entryEl, e.pointerId, entry, 'resize', 0, e.clientX, e.clientY);
                                  }}
                                >
                                  <div className="w-8 h-0.5 rounded bg-white/40" />
                                </div>
                              </div>
                            );
                          })}

                          {/* Move preview ghost */}
                          {isPreviewHere && (() => {
                            const span = dragState!.previewEndIdx - dragState!.previewStartIdx;
                            const origEntry = rows.find(r => r.id === dragState!.entryId);
                            return (
                              <div
                                className="absolute left-0.5 right-0.5 bg-blue-400 border-2 border-blue-600 text-white rounded px-1 py-0.5 pointer-events-none select-none"
                                style={{ top: 0, height: Math.max(1, span) * rowHeight - 1, lineHeight: '1.2', opacity: 0.8, zIndex: 20 }}
                              >
                                <div className="font-medium truncate">{origEntry?.title}</div>
                              </div>
                            );
                          })()}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit Appointment' : 'New Appointment'}>
        {editing && (
          <form onSubmit={e => { e.preventDefault(); handleSave(); }} className="space-y-3">
            <Input label="Title" value={editing.title} onChange={v => setEditing({ ...editing, title: v })} required />
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
              <select value={editing.kind} onChange={e => setEditing({ ...editing, kind: e.target.value as ScheduleEntryKind })}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
                <option value="appointment">Appointment</option>
                <option value="unavailable">Unavailable</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label={editing.end_date ? 'Start date' : 'Date'} value={editing.date} onChange={v => setEditing({ ...editing, date: v })} type="date" />
              <Input label="End date (optional)" value={editing.end_date} onChange={v => setEditing({ ...editing, end_date: v })} type="date" />
            </div>
            {editing.end_date && editing.end_date < editing.date && (
              <p className="text-xs text-red-500 -mt-2">The End date is before the start date.</p>
            )}
            <Checkbox label="All day" checked={editing.all_day} onChange={checked => setEditing({ ...editing, all_day: checked })} />
            {!editing.all_day && (<>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{editing.end_date > editing.date ? 'Start Time (first day)' : 'Start Time'}</label>
              <select value={editing.start_time} onChange={e => {
                const newStart = e.target.value;
                const newStartIdx = slotIndex(newStart);
                const oldDuration = slotIndex(editing.end_time) - slotIndex(editing.start_time);
                const newEndIdx = Math.min(newStartIdx + Math.max(oldDuration, 1), TIME_SLOTS.length - 1);
                setEditing({ ...editing, start_time: newStart, end_time: editing.end_date > editing.date ? editing.end_time : TIME_SLOTS[newEndIdx] });
              }} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
                {timeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{editing.end_date > editing.date ? 'End Time (last day)' : 'End Time'}</label>
              <select value={editing.end_time} onChange={e => setEditing({ ...editing, end_time: e.target.value })}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
                {timeOptions.filter(o => editing.end_date > editing.date || slotIndex(o.value) > slotIndex(editing.start_time)).map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            </>)}
            <div>
              <span className="text-sm font-medium text-gray-700">Calendars</span>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {ALL_CALENDARS.map(cal => (
                  <Checkbox key={cal} label={cal} checked={editing.calendars.includes(cal)}
                    onChange={checked => toggleEditingCalendar(cal, checked)} />
                ))}
              </div>
              {editing.calendars.length === 0 && (
                <p className="text-xs text-red-500 mt-1">Select at least one calendar.</p>
              )}
            </div>

            {!editing.id && !(editing.end_date > editing.date) && (() => {
              const options = repeatOptions(editing.date);
              const selected = options.some(o => o.value === repeat.preset) ? repeat.preset
                : repeat.preset === 'monthly_nth' || repeat.preset === 'monthly_last'
                  ? (options.find(o => o.value === 'monthly_nth' || o.value === 'monthly_last')?.value ?? 'none') : 'none';
              const setNum = (v: string) => setRepeat(r => ({ ...r, interval: Math.max(1, Math.min(99, parseInt(v, 10) || 1)) }));
              const plan = repeatPlan;
              return (
                <div className="space-y-2">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Repeats</label>
                    <select value={selected} onChange={e => chooseRepeat(e.target.value as RepeatPreset)}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
                      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  {repeat.preset === 'custom' && (
                    <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
                      <span>Every</span>
                      <input type="number" min={1} max={99} value={repeat.interval} onChange={e => setNum(e.target.value)}
                        className="w-16 rounded-md border border-gray-300 px-2 py-1.5 text-sm" aria-label="Repeat every" />
                      <select value={repeat.unit} onChange={e => setRepeat(r => ({ ...r, unit: e.target.value as RepeatUnit }))}
                        className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" aria-label="Unit">
                        <option value="day">{repeat.interval === 1 ? 'day' : 'days'}</option>
                        <option value="week">{repeat.interval === 1 ? 'week' : 'weeks'}</option>
                        <option value="month">{repeat.interval === 1 ? 'month' : 'months'}</option>
                      </select>
                      {repeat.unit === 'week' && <span>on {WEEKDAY_NAMES[getNthWeekdayInfo(editing.date).weekday]}</span>}
                      {repeat.unit === 'month' && (
                        <>
                          <span>on the</span>
                          <select value={String(repeat.nth)} onChange={e => setRepeat(r => ({ ...r, nth: e.target.value === 'last' ? 'last' : Number(e.target.value) }))}
                            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" aria-label="Which week">
                            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{ORDINAL_NAMES[n - 1]}</option>)}
                            <option value="last">last</option>
                          </select>
                          <select value={repeat.weekday} onChange={e => setRepeat(r => ({ ...r, weekday: Number(e.target.value) }))}
                            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" aria-label="Weekday">
                            {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
                          </select>
                        </>
                      )}
                    </div>
                  )}
                  {plan && (
                    <>
                      <Input label="Until" type="date" value={repeat.until} onChange={v => setRepeat(r => ({ ...r, until: v }))} required />
                      <p className={`text-xs ${plan.tooMany || (repeat.until && plan.dates.length === 0) ? 'text-red-600' : 'text-gray-500'}`}>
                        {!repeat.until ? 'Pick the last date the appointment repeats.'
                          : plan.tooMany ? `That’s more than ${MAX_RECURRENCE_OCCURRENCES} appointments. Pick an earlier Until date.`
                          : plan.dates.length === 0 ? 'The Until date is before the first appointment.'
                          : <>Creates {plan.dates.length} appointment{plan.dates.length === 1 ? '' : 's'}: {fmtShort(plan.dates[0])} – {fmtShort(plan.dates[plan.dates.length - 1], true)}
                            {plan.rule.first !== editing.date ? ` (starting ${fmtShort(plan.rule.first)}, the first matching date)` : ''}.</>}
                      </p>
                    </>
                  )}
                </div>
              );
            })()}

            {editing.id && editing.recurrence_id && editing.recurrence_frequency && editing.recurrence_end_date && (
              <p className="text-xs text-gray-400 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">
                Part of a recurring series — {describeRecurrence(editing.recurrence_frequency, editing.recurrence_interval || 1, editing.recurrence_end_date, editing.date).toLowerCase()}. Saving below only changes this appointment.
              </p>
            )}

            <div>
              <MemberNameInput label="With (optional)" value={editing.with_name}
                onChange={v => setEditing({ ...editing, with_name: v })}
                placeholder="Search the ward list…"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
              <p className="text-xs text-gray-400 mt-1">Who the appointment is with. A youth picked here (or named in the Title) gets this as their interview on Youth Interviews.</p>
            </div>
            <Textarea label="Notes" value={editing.notes} onChange={v => setEditing({ ...editing, notes: v })} />
            <div className="flex justify-between pt-2">
              <div className="flex gap-3">
                {editing.id && (
                  <button type="button" onClick={handleDelete} className="px-4 py-2 text-sm text-red-600 hover:text-red-800">Delete</button>
                )}
                {editing.id && editing.recurrence_id && (
                  <button type="button" onClick={handleDeleteFuture} className="px-4 py-2 text-sm text-red-600 hover:text-red-800">
                    Delete this and future
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
                {editing.id && editing.recurrence_id && (
                  <button type="button" disabled={saving} onClick={handleSaveToFutureSeries}
                    className="px-4 py-2 border border-blue-600 text-blue-600 rounded-md text-sm hover:bg-blue-50 disabled:opacity-50">
                    Save + apply to future
                  </button>
                )}
                <button type="submit" disabled={saving || editing.calendars.length === 0} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
