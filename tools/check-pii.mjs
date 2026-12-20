#!/usr/bin/env node
// Keeps personal info out of the repository: ward member names, email addresses,
// phone numbers and street addresses. The repo is public, so anything committed is
// published, history included.
//
//   node tools/check-pii.mjs --staged         lines being committed (pre-commit hook)
//   node tools/check-pii.mjs --msg <file>     a commit message (commit-msg hook)
//   node tools/check-pii.mjs --all            every tracked file (CI)
//   node tools/check-pii.mjs --refresh        refresh the local roster check
//
// Emails, phone numbers and street addresses are found by pattern everywhere, CI
// included. Ward member names are checked against the real roster, but only on a
// computer with access to the production database: the roster is read with wrangler
// and kept outside the repo as hashes, never as names
// (~/.bishopric-hub/roster-hashes.txt), refreshed when it is a week old.
//
// Use made-up names in code, tests, comments, commit messages and the Version History
// (e.g. "Alex Sample"). A line that must stay as it is can end with a "pii-ok" comment.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ROSTER_DIR = join(homedir(), '.bishopric-hub');
const ROSTER_FILE = join(ROSTER_DIR, 'roster-hashes.txt');
const WEEK_MS = 7 * 24 * 3600 * 1000;
const SKIP_FILES = /(^|\/)package-lock\.json$|\.(png|jpe?g|gif|ico|webp|woff2?|ttf|pdf|zip)$/i;

// Addresses that are fine to publish: placeholders, GitHub's own, and the app's sender.
const ALLOWED_EMAIL = [
  /@(([a-z0-9-]+\.)*example(\.(com|org|net|test))?|[a-z0-9-]+\.test|demo\.example|yourdomain\.com|email\.com|b\.com)$/i,
  /@users\.noreply\.github\.com$/i, /^noreply@(github|anthropic)\.com$/i, /^support@github\.com$/i,
  /^bishopric-hub@growinghomegreens\.com$/i,
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// US numbers, except the 555 numbers reserved for fiction.
const PHONE = /(?<![\d-])\(?([2-9]\d{2})\)?[-. ]([2-9]\d{2})[-. ](\d{4})(?![\d-])/g;
const STREET = /\b\d{2,6}\s+([NSEW]\.?\s+)?[A-Z][a-z]+(\s+[A-Z][a-z]+)?\s+(St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Way|Ct|Court|Blvd|Boulevard|Pl|Place|Cir|Circle|Pkwy|Parkway)\b\.?/g;

const PLACEHOLDER_STREET = /\b(Sample|Test|Example|Fake|Demo|Placeholder)\b/i;

const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const words = s => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean);

function refreshRoster() {
  const sql = 'SELECT first_name, last_name, preferred_first_name, preferred_last_name FROM ward_members; SELECT name FROM users;';
  // Wrangler's own entry point, run with node: no shell, so the SQL needs no quoting on Windows.
  const wrangler = join(process.cwd(), 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const out = execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'bishopric-hub-db', '--remote', '--json', '--command', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  const [members, users] = JSON.parse(out.slice(out.indexOf('[')));
  const hashes = new Set();
  const add = (first, last) => {
    const f = words(first)[0], l = words(last);
    if (!f || !l.length) return;
    hashes.add(hash([f, ...l].join(' ')));   // "Alex Sample"
    hashes.add(hash([...l, f].join(' ')));   // "Sample, Alex"
  };
  for (const m of members.results) {
    for (const f of [m.first_name, m.preferred_first_name]) for (const l of [m.last_name, m.preferred_last_name]) add(f, l);
  }
  // Hub accounts too, except the shared guest logins ("Sacrament Guest"), which aren't people.
  for (const u of users.results) { const w = words(u.name); if (w.length >= 2 && !w.includes('guest')) add(w[0], w.slice(1).join(' ')); }
  mkdirSync(ROSTER_DIR, { recursive: true });
  writeFileSync(ROSTER_FILE, [...hashes].join('\n') + '\n');
  return hashes;
}

/** The roster's name hashes, refreshed weekly; empty where the database can't be reached (CI, forks). */
function loadRoster({ quiet }) {
  const fresh = existsSync(ROSTER_FILE) && Date.now() - statSync(ROSTER_FILE).mtimeMs < WEEK_MS;
  if (!fresh) {
    try { return refreshRoster(); } catch {
      if (!quiet) console.warn('check-pii: could not read the roster (wrangler not signed in?); checking emails, phones and addresses only.');
    }
  }
  return existsSync(ROSTER_FILE) ? new Set(readFileSync(ROSTER_FILE, 'utf8').split('\n').filter(Boolean)) : new Set();
}

// The account the app's own docs name as the owner (LICENSE, matching examples) is not a ward member mention.
const OWNER = new Set([hash('rich barry'), hash('barry rich'), hash('richard barry'), hash('barry richard')]);

function findIssues(text, roster) {
  const issues = [];
  for (const m of text.matchAll(EMAIL)) if (!ALLOWED_EMAIL.some(re => re.test(m[0]))) issues.push(`email address ${m[0]}`);
  for (const m of text.matchAll(PHONE)) if (m[2] !== '555') issues.push(`phone number ${m[0]}`);
  for (const m of text.matchAll(STREET)) if (!PLACEHOLDER_STREET.test(m[0])) issues.push(`street address "${m[0]}"`);
  if (roster.size) {
    const w = words(text.replace(/[^A-Za-z\s'-]+/g, ' '));
    for (let i = 0; i + 1 < w.length; i++) {
      for (const n of [2, 3]) {
        if (i + n > w.length) continue;
        const h = hash(w.slice(i, i + n).join(' '));
        if (roster.has(h) && !OWNER.has(h)) issues.push(`a ward member's name ("${w.slice(i, i + n).join(' ')}")`);
      }
    }
  }
  return issues;
}

function git(args) { return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }); }

/** [file, line number, text] for each line to check. */
function linesToCheck(mode, arg) {
  const out = [];
  if (mode === '--msg') {
    readFileSync(arg, 'utf8').split('\n').forEach((t, i) => { if (!t.startsWith('#')) out.push(['commit message', i + 1, t]); });
  } else if (mode === '--staged') {
    let file = '', n = 0;
    for (const l of git(['diff', '--cached', '-U0', '--no-color', '--no-ext-diff']).split('\n')) {
      if (l.startsWith('+++ ')) { file = l.slice(4).replace(/^b\//, ''); continue; }
      const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
      if (h) { n = Number(h[1]); continue; }
      if (l.startsWith('+') && file !== '/dev/null' && !SKIP_FILES.test(file)) out.push([file, n++, l.slice(1)]);
    }
  } else if (mode === '--all') {
    for (const file of git(['ls-files']).split('\n').filter(Boolean)) {
      if (SKIP_FILES.test(file) || !existsSync(file)) continue;
      readFileSync(file, 'utf8').split('\n').forEach((t, i) => out.push([file, i + 1, t]));
    }
  }
  return out;
}

const [mode, arg] = process.argv.slice(2);
if (mode === '--refresh') {
  console.log(`check-pii: ${refreshRoster().size} roster name forms saved as hashes in ${ROSTER_FILE}`);
  process.exit(0);
}
if (!['--staged', '--msg', '--all'].includes(mode)) {
  console.error('Usage: check-pii.mjs --staged | --msg <file> | --all | --refresh');
  process.exit(2);
}
const roster = loadRoster({ quiet: mode === '--all' });
// Names in the "Last, First" form can wrap onto two lines in a comment, so also check each line with the next.
const lines = linesToCheck(mode, arg);
const problems = [];
lines.forEach(([file, n, text], i) => {
  if (/pii-ok/.test(text)) return;
  const next = lines[i + 1] && lines[i + 1][0] === file ? ' ' + lines[i + 1][2] : '';
  const issues = new Set(findIssues(text, roster));
  if (next) for (const x of findIssues(text + next, roster)) if (x.startsWith('a ward')) issues.add(x);
  for (const x of issues) problems.push(`  ${file}:${n}  ${x}`);
});
if (problems.length) {
  console.error(`check-pii: personal info found. This repo is public, so it would be published:\n${[...new Set(problems)].join('\n')}`);
  console.error('Use made-up names (e.g. "Alex Sample"), example.com emails and 555 phone numbers. If a match is not personal info, end the line with a "pii-ok" comment.');
  process.exit(1);
}
if (mode !== '--msg') console.log(`check-pii: no personal info found${roster.size ? '' : ' (roster check skipped)'}.`);
