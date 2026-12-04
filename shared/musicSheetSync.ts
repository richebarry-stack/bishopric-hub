// Automatic sync from the ward's music Google Sheet: a script in the sheet posts each
// year tab ("2026", "2027"...) to the hub, and this works out what to fill in. Only
// today-and-later Sundays, and only fields that are blank in the hub, so nothing typed
// in the hub is ever overwritten. Tested in tests/musicSheetSync.test.ts.
import { MUSIC_FIELDS, type MusicField, type MusicPatch, parseDateBlock } from './musicPaste';

export interface SheetTab { name: string; values: string[][] }
export interface ExistingMusicRow { id: number; meeting_date: string | null; [field: string]: unknown }

export interface MusicSheetPlan {
  /** Rows to add: Sundays with no music row yet. */
  inserts: { date: string; patch: MusicPatch }[];
  /** Blank fields to fill on existing rows. */
  updates: { id: number; date: string; patch: MusicPatch }[];
  /** Readable list of what changed, e.g. "Dec 7: Opening #217 Come, Let Us Anew". */
  changes: string[];
}

const FIELD_LABEL: Record<MusicField, string> = {
  organist: 'Organist', chorister: 'Chorister', opening_hymn: 'Opening', sacrament_hymn: 'Sacrament',
  rest_special: 'Rest/Special', closing_hymn: 'Closing',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

export function planMusicSheetSync(tabs: SheetTab[], existing: ExistingMusicRow[], today: string): MusicSheetPlan {
  const byDate = new Map<string, ExistingMusicRow>();
  for (const r of existing) {
    const k = (r.meeting_date || '').slice(0, 10);
    if (k && !byDate.has(k)) byDate.set(k, r);
  }
  const plan: MusicSheetPlan = { inserts: [], updates: [], changes: [] };
  for (const tab of tabs) {
    const year = Number(tab.name.trim());
    if (!/^\d{4}$/.test(tab.name.trim()) || !Array.isArray(tab.values) || tab.values.length === 0) continue;
    const grid = tab.values.map(row => (Array.isArray(row) ? row.map(c => String(c ?? '')) : []));
    const { patches } = parseDateBlock(grid, year);
    for (const date of Object.keys(patches).sort()) {
      if (date < today) continue;
      const row = byDate.get(date);
      const patch: MusicPatch = {};
      for (const f of MUSIC_FIELDS) {
        const value = patches[date][f];
        if (value && (!row || blank(row[f]))) patch[f] = value;
      }
      const fields = Object.keys(patch) as MusicField[];
      if (fields.length === 0) continue;
      if (row) plan.updates.push({ id: row.id, date, patch });
      else plan.inserts.push({ date, patch });
      plan.changes.push(`${shortDate(date)}: ${fields.map(f => `${FIELD_LABEL[f]} ${patch[f]}`).join('; ')}`);
    }
  }
  return plan;
}

/** The Apps Script pasted into the sheet (Extensions > Apps Script). */
export function musicSheetScript(syncUrl: string, token: string): string {
  return `// Sends this sheet's music to the Bishopric Hub. Set up by running setUpMusicSync once.
const HUB_URL = '${syncUrl}';
const TOKEN = '${token}';

function syncMusicToHub() {
  const year = new Date().getFullYear();
  const sheets = SpreadsheetApp.getActive().getSheets()
    .filter(s => /^\\d{4}$/.test(s.getName().trim()) && Number(s.getName().trim()) >= year)
    .map(s => ({ name: s.getName().trim(), values: s.getDataRange().getDisplayValues() }));
  const res = UrlFetchApp.fetch(HUB_URL, {
    method: 'post', contentType: 'application/json', headers: { 'X-Sync-Token': TOKEN },
    payload: JSON.stringify({ sheets }), muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('Hub sync failed (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200));
}

// Run this once: syncs on every edit and every hour, then syncs now.
function setUpMusicSync() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'syncMusicToHub')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncMusicToHub').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  ScriptApp.newTrigger('syncMusicToHub').timeBased().everyHours(1).create();
  syncMusicToHub();
}
`;
}
