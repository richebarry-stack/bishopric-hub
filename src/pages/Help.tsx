import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { BISHOPRIC_CALLINGS, WC_CALLINGS, YC_CALLINGS, CAL_CALLINGS } from '../lib/constants';
import Modal from '../components/Modal';
import { VERSION_HISTORY } from '../../shared/versionHistory';

interface Section {
  title: string;
  icon: string;
  content: React.ReactNode;
}

function Accordion({ sections }: { sections: Section[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="space-y-2">
      {sections.map((s, i) => (
        <div key={i} className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            className="w-full flex items-center gap-3 px-4 py-3 bg-white hover:bg-gray-50 text-left"
            onClick={() => setOpen(open === i ? null : i)}
          >
            <span className="text-lg w-6 text-center">{s.icon}</span>
            <span className="font-medium text-gray-800 flex-1">{s.title}</span>
            <span className="text-gray-500 text-sm">{open === i ? '▲' : '▼'}</span>
          </button>
          {open === i && (
            <div className="px-4 py-4 bg-white border-t border-gray-100 text-sm text-gray-700 space-y-2 leading-relaxed">
              {s.content}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function UL({ items }: { items: string[] }) {
  return (
    <ul className="list-disc list-inside space-y-1 pl-1">
      {items.map((item, i) => <li key={i}>{item}</li>)}
    </ul>
  );
}

const VIEWER_SECTIONS: Section[] = [
  {
    title: 'Current Sacrament Meeting',
    icon: '♫',
    content: (
      <div className="space-y-2">
        <p>This page shows the agenda for the current or upcoming sacrament meeting.</p>
        <p>Use the <strong>‹ ›</strong> arrow buttons at the top to navigate between Sundays, or click <strong>Next Sunday</strong> to jump to the upcoming meeting.</p>
        <p>The agenda displays in order: conducting, music, speakers, prayers, announcements, and ward business.</p>
        <p><strong>Stake Business</strong> is Yes or No. Choose Yes and the agenda fills in the High Councilor’s name (“Brother [Last Name] from the stake high council”); No leaves the line off.</p>
        <p>Use <strong>Copy Text</strong> to copy the full agenda to your clipboard, or <strong>Export PDF</strong> to open a printable version.</p>
      </div>
    ),
  },
  {
    title: 'Music Coordinator — Editing Music',
    icon: '♪',
    content: (
      <div className="space-y-2">
        <p>As music coordinator you can edit the following fields directly on the agenda:</p>
        <UL items={['Chorister', 'Organist', 'Opening Hymn', 'Sacrament Hymn', 'Rest Hymn / Special Music', 'Closing Hymn']} />
        <p>All other fields are view-only for your role.</p>
        <p>After making changes, click <strong>Save Music</strong> at the bottom of the page. Changes are not auto-saved — you must click the button.</p>
      </div>
    ),
  },
  {
    title: 'Changing Your Password',
    icon: '🔒',
    content: (
      <div className="space-y-2">
        <p>Click <strong>Change Password</strong> at the bottom of the sidebar to update your password.</p>
        <p>Enter your current password, then your new password twice. Passwords must be at least 6 characters.</p>
      </div>
    ),
  },
];

const NOT_ATTENDING_SECTION: Section = {
  title: 'Not Attending Classes',
  icon: '◌',
  content: (
    <div className="space-y-2">
      <p>Under Missionary &amp; Covenant Path in the Bishopric hub, and Ward Care in the Ward Council hub; both see the same list, notes and ignored households. Households where someone on LCR’s class and quorum rolls wasn’t marked present in any class or quorum since the start of the previous quarter: first <strong>Nobody attending</strong>, then <strong>Some attending</strong>, which names who hasn’t been present and who has. For example, on Nov 28 it covers Jul 1 onward: the previous quarter plus the current one so far. Current-quarter attendance often isn’t all entered yet, so a household may show up that has come recently.</p>
      <p>Each household shows its members (with their last name when it differs from the household’s), address, phone (the head of household’s, or the spouse’s if that’s blank) and the last Sunday anyone not attending was marked present. LCR keeps attendance for about nine months; “None since” means no check-mark in that time. <strong>Print</strong> opens a letter-size list with both sections.</p>
      <p>Click <strong>+ Note</strong> to add a note to a household (for example who is reaching out); notes print in their own column. <strong>Ignore</strong> leaves a household off the list and the printout for everyone, with an optional reason, until someone clicks <strong>Restore</strong> under Ignored at the bottom.</p>
      <p>Attendance comes from LCR’s Class and Quorum Attendance, synced weekly on Mondays; addresses and phone numbers come from the nightly LCR sync (the saved ordinances report). People who aren’t on any class roll, or are marked out of the ward, aren’t counted.</p>
    </div>
  ),
};

const WC_SECTIONS: Section[] = [
  {
    title: 'Getting Started (Ward Council)',
    icon: '⌂',
    content: (
      <div className="space-y-2">
        <p>Ward Council Hub is for ward council members — use the sidebar to move between pages. Your Dashboard can be customized (⚙ Customize) to show the panels you care about most.</p>
      </div>
    ),
  },
  {
    title: 'My Actions',
    icon: '⚡',
    content: (
      <div className="space-y-2">
        <p>A personal page gathering the action items currently assigned to you. The sidebar link shows a red count badge whenever something needs your attention.</p>
      </div>
    ),
  },
  {
    title: 'WC Meeting Assignments',
    icon: '▦',
    content: (
      <div className="space-y-2">
        <p>Upcoming and past ward council meetings, with opening prayer, spiritual thought, and closing prayer assignments for each.</p>
      </div>
    ),
  },
  {
    title: 'Discussion Topics',
    icon: '◈',
    content: (
      <div className="space-y-2">
        <p>Each organization (Elders Quorum, Relief Society, Primary, etc.) has a Status, Next Steps, and Help Needed field for the upcoming meeting. "Copy from prior meeting" carries forward last week's entries so you can update rather than retype them.</p>
        <p>Categories are editable via "Manage Categories" if your organizations don't match the defaults.</p>
      </div>
    ),
  },
  {
    title: 'Wins for the Ward',
    icon: '★',
    content: (
      <div className="space-y-2">
        <p>A running log of good things happening in the ward, grouped by week — useful for ward council discussion and sharing with leadership.</p>
      </div>
    ),
  },
  {
    title: 'Ward Council Members',
    icon: '⊕',
    content: (
      <div className="space-y-2">
        <p>The people with Ward Council Hub access. Admins can add members, reset passwords, and edit names/emails here.</p>
      </div>
    ),
  },
  {
    title: 'Member Needs',
    icon: '♥',
    content: (
      <div className="space-y-2">
        <p>Health and support needs shared with ward council. Toggle <strong>Pray for</strong> to flag someone for prayer, and mark entries resolved when addressed.</p>
      </div>
    ),
  },
  {
    title: 'New & Returning Members',
    icon: '✚',
    content: (
      <div className="space-y-2">
        <p>Move-ins the bishopric records are added here automatically; add new converts and returning members with <strong>+ Add</strong>. Each has a short checklist (welcome visit, ministering assigned, introduced in ward council, calling, temple discussed) to review in ward council until it's done, then archive it.</p>
      </div>
    ),
  },
  {
    title: 'Gluten Free',
    icon: '⊘',
    content: (
      <div className="space-y-2">
        <p>Ward members who are gluten free, shared by the Bishopric, Ward Council and Youth Council hubs. Type a name in <strong>Add a ward member</strong> and pick them from the ward list; <strong>Remove</strong> takes them off. The flag stays with the member when the ward list syncs from LCR. Someone who moves out stays listed, marked “No longer on the ward list”, until removed.</p>
        <p><strong>Print</strong> opens a letter-size list; <strong>Download PDF</strong> saves it as a PDF file. Only names are shown here.</p>
      </div>
    ),
  },
  NOT_ATTENDING_SECTION,
  {
    title: 'Funerals',
    icon: '✿',
    content: (
      <div className="space-y-2">
        <p>Plan a funeral with the bishopric: date, time, viewing, family contact and a checklist (family visit, elders quorum and Relief Society notified, program, building, luncheon, printed program, grave dedication, follow-up visit). Check items off as they're done.</p>
      </div>
    ),
  },
  {
    title: 'Calendar of Events & Youth Calendar',
    icon: '⇗',
    content: (
      <div className="space-y-2">
        <p>Ward and youth activity calendars. Events flagged "Announce in sacrament" surface automatically in the sacrament meeting agenda.</p>
      </div>
    ),
  },
  {
    title: 'Changing Your Password',
    icon: '⚿',
    content: <p>Use the "Change Password" link in the sidebar footer at any time.</p>,
  },
];

const YC_SECTIONS: Section[] = [
  {
    title: 'Gluten Free',
    icon: '⊘',
    content: (
      <div className="space-y-2">
        <p>Ward members who are gluten free, shared by the Bishopric, Ward Council and Youth Council hubs. Type a name in <strong>Add a ward member</strong> and pick them from the ward list; <strong>Remove</strong> takes them off. The flag stays with the member when the ward list syncs from LCR. Someone who moves out stays listed, marked “No longer on the ward list”, until removed.</p>
        <p><strong>Print</strong> opens a letter-size list; <strong>Download PDF</strong> saves it as a PDF file. Only names are shown here.</p>
      </div>
    ),
  },
  {
    title: 'Getting Started (Youth Council)',
    icon: '⌂',
    content: (
      <div className="space-y-2">
        <p>Youth Council Hub gives access to the Youth Calendar — activity dates, times, and locations for each youth organization (Builders of Faith, Messengers of Hope, Gatherers of Light, Deacons, Teachers, Priests).</p>
        <p>Click a date to edit that week's activities, or add a new date with "+ Add Date".</p>
      </div>
    ),
  },
  {
    title: 'Youth Council Meetings',
    icon: '▦',
    content: (
      <div className="space-y-2">
        <p>Agenda and notes for the ward youth council — usually meets monthly.</p>
        <p>Pick a meeting at the top (the next one is chosen for you). Each meeting has an <strong>Agenda</strong> and <strong>Notes</strong> box, and a row for every quorum and class (Priests, Teachers, Deacons, Gatherers of Light, Messengers of Hope, Builders of Faith) with <strong>Status</strong>, <strong>Next Steps</strong> and <strong>Help Needed</strong>. Click a box to type; it saves when you click away. <strong>Copy from prior meeting</strong> carries the last meeting's agenda and group rows forward.</p>
        <p>Below that, upcoming <strong>Youth Calendar</strong> activities (today through six weeks after the meeting; past activities are left off) and the <strong>Action Items</strong> shared with Youth Council (open, plus ones finished since the last meeting) show automatically. Check an item off right there.</p>
      </div>
    ),
  },
  {
    title: 'Changing Your Password',
    icon: '⚿',
    content: <p>Use the "Change Password" link in the sidebar footer at any time.</p>,
  },
];

const SACRAMENT_MUSIC_SECTION: Section = {
  title: 'Sacrament Music',
  icon: '♬',
  content: (
    <div className="space-y-2">
      <p>A spreadsheet-style page of every Sunday in the year, grouped by month: Organist, Chorister, Opening, Sacrament, Rest/Special and Closing. Click a cell to type; press Enter to move down to the next Sunday. Each change saves when you leave the cell, and shows on Sacrament Planning and the sacrament agenda.</p>
      <p><strong>Pasting from the music spreadsheet:</strong> copy the rows <em>including the date column</em> (month rows like “January” and week rows like “Fast Sunday 4” are fine), click any cell, and paste. Each row lands on its Sunday by date, and blank cells are skipped so nothing already entered is erased. A combined cell like “Dana Sample, organist Jo Example, chorister” is split into the two columns.</p>
      <p>Copied without the date column, the block fills down from the cell you clicked, one Sunday per row. Use the arrows by the year to see other years.</p>
      <p><strong>Automatic sync from the music sheet:</strong> a script in the ward’s music Google Sheet sends its year tabs (this year and later) to the hub whenever the sheet is edited and once an hour. Only blank fields on upcoming Sundays are filled in, so anything typed here is never overwritten, and past Sundays never change. The line at the top of the page shows when the sheet last checked in and what it last filled in. An admin sets it up with <strong>Set up sheet sync</strong>, which shows the script to paste into the sheet (Extensions › Apps Script) and run once; <strong>New sheet script</strong> replaces it if the key is ever lost.</p>
      <p>The Music Coordinator signs in straight to this page; it’s the only page in their hub.</p>
    </div>
  ),
};

const FULL_SECTIONS: Section[] = [
  {
    title: 'Getting Started',
    icon: '⌂',
    content: (
      <div className="space-y-2">
        <p>Bishopric Hub is a private planning tool. Use the sidebar to navigate between pages. Drag the <strong>⠿</strong> handle next to any nav item to reorder it — your order is saved per user.</p>
        <div className="space-y-1">
          <p><strong>Admin</strong> — full access including user management and renaming page links.</p>
          <p><strong>Editor</strong> — full access to all planning pages; cannot manage users.</p>
          <p><strong>Viewer</strong> — Current Sacrament Meeting page only. Music coordinators can edit music fields; website administrators are read-only.</p>
        </div>
      </div>
    ),
  },
  {
    title: 'My Actions',
    icon: '⚡',
    content: (
      <div className="space-y-2">
        <p>A personal page gathering everything currently assigned to you — action items, a calling you need to extend, an interview you need to set up, and more. Sacrament meeting agenda assignments (speaking, prayers, chorister, organist) aren't listed here — they're already on the agenda. The clerk also sees a set of LCR record-keeping reminders here (sustainings, settings apart, releases, and baby church records that need recording) regardless of who they're assigned to.</p>
        <p>The <strong>My Actions &amp; Notes</strong> link in the sidebar opens two tabs: <strong>Actions</strong> and your private <strong>Notes &amp; To-Dos</strong>. It shows a red count badge whenever something needs your attention, so you don't have to open the page to know. Click it to see the details and jump straight to the relevant page. You can also manage most items right there: check an Action Item done or <strong>Edit</strong> it (task, assignee, due date, notes); change a calling’s status or an interview’s setup status; mark a clerk item <strong>Recorded in LCR</strong> (or a baby’s <strong>Record created</strong>); or move a welfare case’s next follow-up date. <strong>+ Add notes</strong> / <strong>Edit notes</strong> on callings, interviews, clerk items and welfare follow-ups records notes on that item; they’re the same notes shown on its own page. Finished items drop off the list. Prayer and rotating assignments and interview bookings link to their pages.</p>
        <p>Matching is by name, so an assignment only shows up here if it was assigned to your exact account name — use the "Select or type name…" list on Action Items, Calling Pipeline, and the interview pages to pick your name from the list of accounts rather than typing it, so it matches reliably. Note that conducting an interview isn't itself a My Actions item — only setting one up is.</p>
      </div>
    ),
  },
  {
    title: 'Current Sacrament Meeting',
    icon: '♫',
    content: (
      <div className="space-y-2">
        <p>Plan the upcoming sacrament meeting agenda. Changes auto-save a few seconds after you stop typing.</p>
        <UL items={[
          'Navigate between Sundays with the ‹ › arrows or click Next Sunday.',
          'For a Sunday with no sacrament meeting, set the meeting type at the top to Stake Conference or General Conference — the agenda is hidden for that week (nothing already entered is deleted).',
          'Add speakers with "+ Add speaker". Use the ↑↓ arrows to reorder them.',
          'Add extra agenda notes with "+ Add agenda item".',
          'Add optional items (Child Blessing, Confirmation, Priesthood Advancement) with the buttons at the bottom of the agenda.',
          '"Copy Text" copies a plain-text agenda to your clipboard.',
          '"Export PDF" opens a printable version.',
          '"Save to Sacrament Planning" saves all fields to the database immediately.',
        ]} />
        <p>The <strong>Conducting</strong> field is auto-populated each month from the rotating assignments but can always be overridden.</p>
        <p>Callings at <em>Called &amp; accepted</em> status appear in To Be Sustained automatically. Callings at <em>Need to thank at pulpit</em> appear in To Be Thanked. Past dates show a saved snapshot instead of live data.</p>
        <p>Youth quorum and class callings (presidencies, secretaries and priests quorum assistants) aren't sustained or thanked in sacrament meeting. It isn't announced until the quorum or class has done it: once one is marked <em>Sustained</em> (or a youth release is <em>Released</em>), it's listed once under <strong>Youth Callings (for awareness)</strong>. Saving that Sunday's agenda records it as announced, so it doesn't come back the next week; × leaves it for a later Sunday.</p>
      </div>
    ),
  },
  {
    title: 'Sacrament Planning',
    icon: '♪',
    content: (
      <div className="space-y-2">
        <p>A list view of sacrament meeting themes and conducting assignments across all weeks. Click any row to edit its theme, scripture references, conducting, and meeting link. Useful for planning months in advance.</p>
        <p>Easter, Christmas on a Sunday and 5th Sundays are labeled automatically. Check <strong>Primary Program</strong> on the Sunday the children present, and it gets a Primary Program label.</p>
      </div>
    ),
  },
  SACRAMENT_MUSIC_SECTION,
  {
    title: 'Text Button',
    icon: '✆',
    content: (
      <div className="space-y-2">
        <p>A <strong>Text</strong> button appears on Speakers &amp; Prayers (open a person's row) and on each interview list. It opens your phone's own messaging app with the number and a suggested message filled in, which you can change before sending. The message opens by saying who it's from, in case they don't have your number saved. Uncheck <strong>Say who it's from</strong> to leave that out (changing it resets the suggested message). A prayer invitation names the meeting: on a Sunday it asks about today's sacrament meeting, on a Friday or Saturday about this coming Sunday (with the date), and otherwise about the upcoming sacrament meeting with its date. Sundays marked as having no meeting are skipped. The hub doesn't send anything itself. On a computer, use <strong>Copy numbers</strong> and <strong>Copy message</strong>.</p>
        <p>Anyone under 18, or still counted as youth (until September 1 of the year they turn 18), is never texted alone. Their parents (the head of house and spouse) are added to the text and listed first. You can take one parent off, but not both. The suggested text asks the youth directly and says their parents are included for awareness. If they have no phone number, or you take them off the text, it goes to the parents only and asks whether their child will do it. If no parent has a number, the button shows <em>No number</em> instead; hover over it to see why.</p>
        <p>Phone numbers come from LCR each night. On Ward Members, admins can add a number for someone LCR has none for. That number is used first, and the LCR sync never changes it. If LCR later has a different number, Ward Members asks an admin to choose which one to keep.</p>
        <p>Some phones handle group texts differently, so check the To line in your messaging app before sending. Keep private details, like the reason for an interview, out of the text.</p>
      </div>
    ),
  },
  {
    title: 'Search',
    icon: '⌕',
    content: (
      <div className="space-y-2">
        <p>Type a name or word in the <strong>Go to page or search…</strong> box at the top of the menu (Bishopric hub). Matching page names show as before; choose <strong>Search the hub for “…”</strong>, or press Enter when no page name matches, to open the search results.</p>
        <p>Search looks through calendar appointments on every bishopric calendar, interviews, the Calling Pipeline (adult and youth), bishopric meeting agenda items, notes and move-ins/outs, action items, member needs, new &amp; returning members, welfare, and youth council and ward council meetings and topics. Every word must match, in any order, so <em>Dana Sample</em> also finds “Sample, Dana”.</p>
        <p>Results are grouped by kind, newest first, with the date and the matching text. Click one to open the page it's on (Ward Council results switch you to the Ward Council hub). Private notes on My Notes aren't searched.</p>
      </div>
    ),
  },
  {
    title: 'Messages & Message Board',
    icon: '✉',
    content: (
      <div className="space-y-2">
        <p><strong>Messages</strong> (the envelope at the top right of every page) are private conversations with one or more hub users. Choose <strong>+ New Message</strong>, search for people by name or calling, and write. Anyone in the conversation can reply. Only the people in a conversation can read it, admins included. You can edit or delete your own messages, and <strong>Leave conversation</strong> takes it off your list while the others keep it.</p>
        <p>When someone sends you a message, you get an email saying who wrote, with a link back to the hub, unless you've turned off email notifications. The email never includes the message itself. When you have unread messages, the envelope turns red and shows how many conversations have something new, and the browser tab's title starts with that number.</p>
        <p>The <strong>Message Board</strong> (in the menu under My Actions &amp; Notes) is for announcements and discussion for everyone in a hub. There's one each for the Bishopric, Ward Council and Youth Council hubs, and you see the board for whichever hub you're in. Anyone who can open that hub can post and reply, Ward Council members included. You can edit and delete your own posts and replies. Admins can also pin a post to the top of a board and delete any post or reply. Board posts don't send emails; the red number next to Message Board counts new posts and replies since you last looked.</p>
      </div>
    ),
  },
  {
    title: 'Calling Pipeline',
    icon: '◉',
    content: (
      <div className="space-y-2">
        <p>An orange <strong>Duplicate</strong> tag next to a name means that person has another open entry for the same calling (two calls) or the same release (two releases), on this page or the youth page. A note at the top counts them. Hover the tag to see the other entry's status, then delete or finish the extra one. Entries that are complete or declined don't count.</p>
        <p><strong>Youth Calling Pipeline</strong> is the same page for callings for youth (from January of the year they turn 12 until 18), such as quorum and class presidencies, secretaries and assistants. Each entry shows on only one of the two pages: by the member's age, or, for an entry with no matched member, by whether the calling is one youth hold. Saving an entry that belongs on the other page moves it there.</p>
        <p>On Youth Calling Pipeline, the Calling suggestions list only youth callings (quorum and class presidencies, secretaries and priests quorum assistants). <strong>+ New Presidency</strong> reconstitutes a whole quorum or class presidency at once: pick the quorum or class, and type the new person for each position next to who holds it now in LCR. It adds a Calling entry for every position (leave a name blank to fill it in later) and a Release entry for each person being replaced; anyone kept in the same position is left alone.</p>
        <p>Track callings from initial discussion through completion. Statuses move in order:</p>
        <UL items={[
          '1. Discussion → 1.5 On hold (optional) → 2. Pray about → 3. Approved and assigned → 3.5 With stake (optional, while the stake handles it)',
          '4. Called & accepted → 6. Sustained → 7. Set apart → 8. Calling complete',
          '9. In release discussion → 10. Need to release → 11. Need to thank at pulpit → 12. Released → 13. Release complete',
        ]} />
        <p>Callings at <strong>4. Called &amp; accepted</strong> appear automatically in the "To Be Sustained" section of the sacrament agenda. Callings at <strong>11. Need to thank at pulpit</strong> appear in "To Be Thanked."</p>
        <p>Youth quorum and class callings are sustained and released in the quorum or class instead, so Youth Calling Pipeline doesn't offer the pulpit steps (4. Called &amp; accepted, 11. Need to thank at pulpit). The next step after Approved and assigned is <strong>5. Call &amp; accepted, handle in class/quorum</strong>, and after Need to release it's <strong>11.5 Release in class/quorum</strong>, then 12. Released. They're then announced once on the sacrament agenda for awareness.</p>
        <p>Elders quorum callings other than the president and counselors (who go through the stake), including the secretary, are extended, sustained, set apart and released by the elders quorum, not in sacrament meeting or by the bishopric. After <strong>2. Pray about</strong>, the next step is <strong>5.5 With elders quorum</strong> (no bishopric member is assigned), then 6. Sustained and 7. Set apart once the elders quorum has done each. A release goes from 2. Pray about to <strong>11.7 Release in elders quorum</strong>, then 12. Released. They never appear on the sacrament agenda, and the bishopric gets no Setting Apart interview for them, but the clerk still gets the usual items on My Actions to record the sustaining, setting apart and release in LCR.</p>
        <p>Three checkboxes track LCR record-keeping — sustaining, setting apart, and (once released) release — each surfaced to the clerk on My Actions until checked. Reaching <strong>6. Sustained</strong> also auto-creates a "Setting Apart" entry on Other Interviews, which clears itself once the setting apart box here is checked or the calling is deleted.</p>
        <p>When LCR is fully up to date, an entry moves to Complete by itself: a calling at <strong>7. Set apart</strong> with both its sustaining and setting apart recorded in LCR becomes <strong>8. Calling complete</strong>, and a release at <strong>12. Released</strong> with its release recorded becomes <strong>13. Release complete</strong>. This happens when you check the boxes on the entry or from My Actions, or accept an LCR update. Complete and declined entries need no more tracking, so they're hidden; they're kept, not deleted. Check <strong>Show completed and declined</strong> under the search box to see them (picking one of those statuses in the status list shows them too). They still turn up in the hub search, and opening one shows its full history. Statuses with a .5 (On hold, With stake) are side paths off the usual flow.</p>

        <p><strong>LCR updates wait for you.</strong> The weekly LCR sync never moves a status itself. When LCR shows someone sustained or set apart, or a calling ready for Complete, the entry gets a blue <strong>LCR</strong> tag next to its status, and a note at the top counts them. <strong>Accept</strong> moves the entry to that status, and <strong>✕</strong> dismisses it, so that update isn't offered again (a newer one, such as set apart after sustained, still is). The sustaining and setting apart checkmarks still record what LCR shows right away. Releases are never taken from LCR, since the hub's calling names often differ from LCR's official ones; move releases yourself.</p>      </div>
    ),
  },
  {
    title: 'Youth / Temple / Other Interviews',
    icon: '◎',
    content: (
      <div className="space-y-2">
        <p>Interview tracking is split across three pages so each stays easy to scan: <strong>Youth Interviews</strong>, <strong>Adult Temple Interviews</strong> (endowed/unendowed/limited-use recommends; anyone still in the youth program, including an 18-year-old who still has a Youth Interviews row, stays off it until that row is deleted; each June, anyone 18 or older is removed from Youth Interviews automatically), and <strong>Other Interviews</strong> (calling interviews, setting apart, patriarchal blessing referrals, mission prep, and everything else). Every category always shows on its page, even with nothing pending, so it's clear what's covered.</p>
        <p>Each interview has two separate assignments: an <strong>Interviewer</strong> (who conducts the interview) and a <strong>Setup</strong> assignment (who schedules it, with its own Not started/Contacted/Scheduled/Done status). Only the setup assignment shows up on that person's My Actions — the interview itself is the interviewer's normal duty, not a to-do reminder.</p>
        <p><strong>Youth Interviews</strong> are handled automatically: every active youth (ages 12–17) is kept in a single merged section, added and re-bucketed between ages 12–15 and 16–17 as they have birthdays — no manual entry needed. Every youth is interviewed every 6 months: for ages 12–15, alternate between the bishop and the counselor over that youth's quorum/class; for ages 16–17, both interviews should be with the bishop himself, if possible.</p>
        <p>Youth status isn't set by hand; it's computed from the dates you enter: <strong>Scheduled</strong> (a future Next Interview Date is set), <strong>Up to date</strong> (interviewed within the last 6 months), or <strong>Due</strong> (neither). Members who age out or become inactive drop out of the default view — use "Show aged-out/inactive" to see them.</p>
        <p>A recommend's expiration is stored by month; it's treated as expiring on the last day of that month for the color-coded due/overdue highlighting. The Rec. Expires field doesn't apply to every interview type, so it's hidden where it wouldn't mean anything (e.g. patriarchal blessing referrals, mission prep, setting apart).</p>
        <p>An interview linked to a ward member shows that member’s temple recommend, the same one shown on Ward Members and kept current by the LCR sync. Changing the date on the interview changes it for the member.</p>
        <p>Setting apart is tracked automatically: once a calling reaches <strong>Sustained</strong> in the Calling Pipeline, an unassigned "Setting Apart" entry appears on Other Interviews; it disappears once the setting apart is recorded in LCR there, or if the calling is deleted.</p>
        <p>Editing a linked youth's name here also corrects it on Ward Members (their "ward directory" name). A separate <strong>Preferred Name</strong> field lets you set a casual name (e.g. "Bud") shown instead everywhere this person appears, without touching their legal name.</p>
      </div>
    ),
  },
  {
    title: 'Ordinances',
    icon: '💧',
    content: (
      <div className="space-y-2">
        <p>Track baptisms and Aaronic Priesthood advancement (Deacon, Teacher, Priest) from discussion through recording.</p>
        <p>A <strong>Suggested this year</strong> box lists children turning 8 and young men turning 12, 14, or 16 this year, computed from birth dates and gender on Ward Members — click <strong>Track</strong> to add one, or <strong>Dismiss</strong> to hide it.</p>
        <p>For a deacon, teacher or priest, set <strong>Sustain in sacrament meeting on</strong> to the Sunday he'll be presented. Saving adds the sustaining wording to that Sunday's Ward Business and moves him to <strong>Sustained</strong>; changing the Sunday moves the wording. Once an ordinance is <strong>Completed</strong>, the clerk gets a "Record in LCR" item on My Actions until it's marked <strong>Recorded</strong>.</p>
      </div>
    ),
  },
  {
    title: 'Covenant Path',
    icon: '↗',
    content: (
      <div className="space-y-2">
        <p>Lists of members who may be ready for their next ordinance or blessing, built from the nightly LCR sync: patriarchal blessing, children approaching baptism, not baptized, priesthood office behind age, not endowed, married but not sealed, endowed without a current recommend, mission-age young men, part-member households (from LCR’s report; when the non-member is married to someone other than the head couple, such as a parent living with them or a married child, it says whose spouse), and households without a Melchizedek Priesthood holder.</p>
        <p>Click a list to open it. The ages for the patriarchal blessing, not baptized and not endowed lists can be changed at the top.</p>
        <p><strong>Hide</strong> takes someone off one list (for example a member who isn’t accountable), with an optional reason. Hidden people stay hidden for everyone until you click <strong>Show hidden</strong> and <strong>Restore</strong>.</p>
        <p>Click <strong>+ Bishopric</strong> or <strong>+ Ward Council</strong> on anyone to put them on that group’s upcoming meetings: the Covenant Path section of the Current Bishopric Meeting, and “From the bishopric” on the Ward Council’s Discussion Topics page, plus a panel on each Dashboard. Add an optional note for the agenda. They stay on until you click the button again (or Remove on the agenda), or until they drop off the list because the step is done. The ward council only sees people you add for them, with the name, a general topic such as “Temple preparation”, and your note; it never sees the list name, ages or other details.</p>
        <p>Patriarchal blessing status comes only from LCR’s Patriarchal Blessing Status report each night; it can’t be changed in the hub. Anyone LCR shows as received gets a PB badge in the Ordinances column on Ward Members and drops off the Patriarchal blessing list.</p>
      </div>
    ),
  },
  NOT_ATTENDING_SECTION,
  {
    title: 'Tasks',
    icon: '☑',
    content: (
      <div className="space-y-2">
        <p>Action items for the bishopric. Assign tasks to individuals and check them off when done. Click an item to add <strong>Notes</strong> (progress, details); they show under the item and are included in search.</p>
        <p><strong>Assigned To</strong> is a "Select or type name…" list of accounts — picking a name here (rather than typing it freely) is what lets the task show up correctly on that person's My Actions page.</p>
        <p>The <strong>Share with</strong> field controls which group sees the task (Bishopric, Ward Council, or Youth Council).</p>
      </div>
    ),
  },
  {
    title: 'Bishopric Meetings',
    icon: '▦',
    content: (
      <div className="space-y-2">
        <p>Agenda and minutes for weekly bishopric meetings. Record spiritual thought, opening and closing prayers, handbook training topic and section, and meeting notes.</p>
        <p>Check <strong>No meeting</strong> if the meeting is cancelled and note the reason.</p>
        <p><strong>Rotation</strong> (on Bishopric Meeting Planning) sets which roles take turns with the opening prayer, closing prayer and handbook training, and in what order. Each week the opening prayer goes to the next role and the closing prayer and handbook training to the next two after it. Names come from LCR callings (the High Councilor from the hub’s High Councilor account), and on upcoming meetings they change automatically when someone new gets the calling; a vacant role keeps the last name. Typing a different name on a meeting takes that assignment out of the rotation. <strong>Save and apply</strong> fills in meetings from a start date, either only blanks or replacing names already there.</p>
        <p><strong>+ Add Meetings</strong> adds a meeting every Sunday in a date range (for example all of next year), skipping Sundays that already have one, with the rotation filled in.</p>
        <p>The nightly LCR sync adds new move-ins and move-outs from LCR’s Members Moved In and Moved Out reports to the next meeting’s <strong>Move-ins</strong> and <strong>Move-outs</strong> lists, one line per household. Each move is added once, so check it off or delete it when you’re done.</p>
        <p><strong>Copy from last week</strong> brings forward last week’s agenda, move-in, move-out and other items, except ones that were checked off.</p>
      </div>
    ),
  },
  {
    title: 'Member Needs',
    icon: '♥',
    content: (
      <div className="space-y-2">
        <p>Track members who need support — health, emotional, or other needs.</p>
        <p>Toggle <strong>Pray for</strong> to flag someone for prayer in meetings. Mark entries resolved when the need is addressed. Use <strong>Share with</strong> to control which leadership group can see the entry.</p>
      </div>
    ),
  },
  {
    title: 'Missionary Pipeline',
    icon: '✈',
    content: (
      <div className="space-y-2">
        <p>Track prospective missionaries, currently serving missionaries, and recently returned missionaries.</p>
        <p>Record temple preparation status, call received, report date, release date, and current status.</p>
        <p>Once a missionary is <strong>Released from Mission Field</strong>, open their record for a follow-up checklist: released by the stake president, homecoming talk, reports to the high council and ward council, a calling, and a current temple recommend. Progress shows next to their name.</p>
        <p>Anyone from <strong>Candidate Completing Forms</strong> up until they enter the MTC appears automatically on the dashboards' <strong>Missionaries</strong> prayer list, and drops off once they enter the MTC. Tap 🙏 on the dashboard to take someone off the list; turn it back on from their Missionary Pipeline record.</p>
      </div>
    ),
  },
  {
    title: 'Babies',
    icon: '★',
    content: (
      <div className="space-y-2">
        <p>Track new babies — expected, born, blessed, and recorded. Fields include due/birth date and blessing date.</p>
        <p>A "Church record created (LCR)" checkbox tracks whether the clerk has recorded the baby's record — checking it while status is Blessed also advances status to Recorded. Until it's checked on a Blessed baby, it shows up on the clerk's My Actions. Babies still Expecting also appear in the Dashboard's Upcoming Events.</p>
      </div>
    ),
  },
  {
    title: 'Out of Town',
    icon: '⇢',
    content: (
      <div className="space-y-2">
        <p>Track when bishopric members or key leaders will be away. Helps with scheduling coverage and assignments.</p>
        <p>Record who, start date, end date, and notes.</p>
      </div>
    ),
  },
  {
    title: 'Calendar Events',
    icon: '▣',
    content: (
      <div className="space-y-2">
        <p>Track upcoming ward events. Toggle <strong>Announce in sacrament</strong> to flag items that need to be mentioned over the pulpit.</p>
        <p>Events can be shared with specific leadership groups.</p>
      </div>
    ),
  },
  {
    title: 'Bishop Schedule',
    icon: '🕐',
    content: (
      <div className="space-y-2">
        <p>Track the bishop's individual appointments with start time, end time, title, and notes. Separate from the bishopric meeting schedule.</p>
        <p>To make a recurring appointment, pick from <strong>Repeats</strong> when adding it: every day, every week or every other week on that weekday, or every month on that date's weekday (e.g. the 1st Sunday, or the last Sunday when the date is in the last week of the month). <strong>Custom…</strong> sets every N days, weeks or months, and for months any 1st–4th or last weekday; the series starts on the first matching date. <strong>Until</strong> starts 3 months out, and the line under it shows how many appointments will be created.</p>
        <p><strong>Subscribe</strong> (on Bishop and Counselor Schedule) gives you a private link for Google, Apple or Outlook Calendar so these appointments, and Sundays you're conducting, show on your phone. Pick which schedules it includes. Anyone with the link can see the appointments, so keep it private; <strong>Make a new link</strong> turns the old one off.</p>
      </div>
    ),
  },
  {
    title: 'Interview Booking',
    icon: '🗓',
    content: (
      <div className="space-y-2">
        <p>Offer open interview times on the Bishop's or a counselor's schedule that members can book themselves at <span className="font-mono">/book-interview</span>, without logging in. Copy the link for one person from the top of the page, or share the general link so members choose who to meet with.</p>
        <p>Add a range (e.g. 7–9 PM in 20-minute slots), optionally repeating weekly. Times that clash with that person's calendar are skipped, and an open time is hidden from members whenever something else is on the calendar then.</p>
        <p>A booking adds the appointment to that schedule and shows on My Actions (and by email) for that person and the executive secretaries. Members give their name, a phone or email, and a general purpose; they never see who else booked. <strong>Cancel booking</strong> removes the appointment and reopens the time (let the member know yourself).</p>
      </div>
    ),
  },
  {
    title: 'New & Returning Members',
    icon: '✚',
    content: (
      <div className="space-y-2">
        <p>Move-ins entered on Current Bishopric Meeting (from October 2026 on) are added automatically a few minutes after they're typed; add new converts and returning members with <strong>+ Add</strong>. Each has a checklist: bishopric welcome visit, ministering assigned, introduced in ward council, calling extended, temple discussed (General Handbook 23.5). The ward council sees and updates the same list. Archive someone when they're settled, or use the trash button to remove them for good (a deleted move-in isn't added back).</p>
      </div>
    ),
  },
  {
    title: 'Welfare Follow-up',
    icon: '🔒',
    content: (
      <div className="space-y-2">
        <p>Visible to everyone in the Bishopric hub (not the Ward Council hub). Track who is receiving help (fast offering, bishop's order, self-reliance plan, referral), its status and the next follow-up date. Keep amounts and details in the Church's own systems. Follow-ups due within a week show on the Bishop's My Actions (and in his email) as "Welfare follow-up: [name]" with no other details.</p>
      </div>
    ),
  },
  {
    title: 'Gluten Free',
    icon: '⊘',
    content: (
      <div className="space-y-2">
        <p>Ward members who are gluten free, shared by the Bishopric, Ward Council and Youth Council hubs. Type a name in <strong>Add a ward member</strong> and pick them from the ward list; <strong>Remove</strong> takes them off. The flag stays with the member when the ward list syncs from LCR. Someone who moves out stays listed, marked “No longer on the ward list”, until removed.</p>
        <p><strong>Print</strong> opens a letter-size list; <strong>Download PDF</strong> saves it as a PDF file. Only names are shown here.</p>
      </div>
    ),
  },
  {
    title: 'Funerals',
    icon: '✿',
    content: (
      <div className="space-y-2">
        <p>Plan a funeral with the family (General Handbook 29.5): date and time, viewing, family contact, who presides and conducts, and a checklist from the family visit to the follow-up visit afterward. The ward council hub sees the same page so the elders quorum and Relief Society can help. A warning shows if the date is a Sunday.</p>
      </div>
    ),
  },
  {
    title: 'Homebound Sacrament',
    icon: '⌂',
    content: (
      <div className="space-y-2">
        <p>Members who receive the sacrament at home, in a care facility or in the hospital, how often, and the priesthood holders assigned (General Handbook 29.2.1.5). <strong>Mark today</strong> records when it was last administered. Bishopric only.</p>
      </div>
    ),
  },
  {
    title: 'Bishopric Assignments',
    icon: '⟳',
    content: (
      <div className="space-y-2">
        <p>Rotating monthly assignments for who plans and conducts sacrament meeting and who gives the primary message.</p>
        <p>Month, Plan &amp; Conduct and Primary Message are dropdowns. The names come from whoever has the Church Role <strong>Bishop</strong>, <strong>First Counselor</strong> or <strong>Second Counselor</strong> on the Users page, so update those roles when the bishopric changes. A saved name that's no longer in the bishopric shows as &ldquo;(not current)&rdquo; until you change it.</p>
        <p>When an assignment is saved for a month, the system automatically fills in the <strong>Conducting</strong> field for every Sunday in that month — up to 12 months ahead. Individual Sundays can always be overridden.</p>
        <p>The auto-fill runs in the background each time someone logs in.</p>
      </div>
    ),
  },
  {
    title: 'Important Links',
    icon: '⇗',
    content: (
      <div className="space-y-2">
        <p>A list of frequently-used URLs — handbooks, tools, forms, or any resources the bishopric references often. Add a title, URL, and optional description for each link.</p>
      </div>
    ),
  },
  {
    title: 'Annual Duties',
    icon: '🗓',
    content: (
      <div className="space-y-2">
        <p>Recurring seasonal duties — tithing declaration, ward conference, annual budget, youth camp planning, and ward history. Each has a month window (edit it to match your ward's actual schedule).</p>
        <p>Duties are grouped into <strong>In Window Now</strong>, <strong>Upcoming</strong>, and <strong>Done This Year</strong>. Click <strong>Mark done</strong> once completed; it resets automatically the following year.</p>
        <p>Duties that are currently in their window and not yet done show in the Dashboard’s <strong>Action Items</strong> panel, marked “annual duty”.</p>
      </div>
    ),
  },
  {
    title: 'Youth Council Meetings',
    icon: '▦',
    content: (
      <div className="space-y-2">
        <p>Agenda and notes for the ward youth council — bishopric, quorum/class presidencies, and advisers usually meet monthly. Available to both the Bishopric and Youth Council hubs.</p>
        <p>Pick a meeting at the top (the next one is chosen for you). Each meeting has an <strong>Agenda</strong> and <strong>Notes</strong> box, and a row for every quorum and class (Priests, Teachers, Deacons, Gatherers of Light, Messengers of Hope, Builders of Faith) with <strong>Status</strong>, <strong>Next Steps</strong> and <strong>Help Needed</strong>. Click a box to type; it saves when you click away. <strong>Copy from prior meeting</strong> carries the last meeting's agenda and group rows forward.</p>
        <p>Below that, upcoming <strong>Youth Calendar</strong> activities (today through six weeks after the meeting; past activities are left off) and the <strong>Action Items</strong> shared with Youth Council (open, plus ones finished since the last meeting) show automatically. Check an item off right there.</p>
        <p>Bishopric members and admins can rename, add or remove groups with <strong>⚙ Manage groups</strong>.</p>
      </div>
    ),
  },
  {
    title: 'Hub Access by Calling',
    icon: '⊞',
    content: (
      <div className="space-y-3">
        <p>Each calling is automatically assigned to a hub when a user account is created or approved. Users can only access the pages in their assigned hub.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {([
            { label: 'Bishopric Hub', desc: 'Full bishopric + ward council access', color: 'border-blue-200 bg-blue-50', header: 'text-blue-800', callings: BISHOPRIC_CALLINGS },
            { label: 'Ward Council Hub', desc: 'Ward council access only', color: 'border-emerald-200 bg-emerald-50', header: 'text-emerald-800', callings: WC_CALLINGS },
            { label: 'Youth Council Hub', desc: 'Youth calendar only', color: 'border-amber-200 bg-amber-50', header: 'text-amber-800', callings: YC_CALLINGS },
            { label: 'Calendar Hub', desc: 'Calendar of events only (the Music Coordinator gets the Sacrament Music page instead)', color: 'border-violet-200 bg-violet-50', header: 'text-violet-800', callings: CAL_CALLINGS },
          ] as const).map(({ label, desc, color, header, callings }) => (
            <div key={label} className={`rounded-lg border p-3 ${color}`}>
              <p className={`text-xs font-bold uppercase tracking-wide mb-0.5 ${header}`}>{label}</p>
              <p className="text-xs text-gray-500 mb-2">{desc}</p>
              <ul className="space-y-0.5">
                {(callings as readonly string[]).map(c => (
                  <li key={c} className="text-xs text-gray-700">{c}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    title: 'Users (Admin Only)',
    icon: '⊕',
    content: (
      <div className="space-y-2">
        <p>Manage user accounts. Admins can:</p>
        <UL items={[
          'Add new users with a name, email, password, app role, and church role.',
          "Change any user's app role (admin / editor / viewer) using the inline dropdown.",
          "Change any user's church role inline.",
          'Force a password reset for any user.',
          'Delete accounts.',
        ]} />
        <p><strong>App role</strong> controls what pages and actions a user can access. <strong>Church role</strong> identifies their calling — viewer accounts with the church role "Music Coordinator" can edit music fields on the sacrament agenda; "Website Administrator" viewers are read-only.</p>
      </div>
    ),
  },
  {
    title: 'Renaming Page Links (Admin Only)',
    icon: '✎',
    content: (
      <div className="space-y-2">
        <p>Admins can rename any sidebar link. Click <strong>Rename Links</strong> at the bottom of the sidebar, edit the labels, then click <strong>Save Labels</strong>. The new names are stored in the database and visible to all users. Click the <strong>↩</strong> icon next to any label to reset it to its default name.</p>
      </div>
    ),
  },
  {
    title: 'Changing Your Password',
    icon: '🔒',
    content: (
      <div className="space-y-2">
        <p>Click <strong>Change Password</strong> at the bottom of the sidebar. Enter your current password and your new password twice. Passwords must be at least 6 characters.</p>
      </div>
    ),
  },
  {
    title: 'Emergency Admin Password Recovery',
    icon: '🚨',
    content: (
      <div className="space-y-3">
        <p>If the primary admin is locked out and no other admin can reset the password, use the emergency recovery endpoint.</p>
        <p><strong>One-time setup (do this now while logged in):</strong></p>
        <ol className="list-decimal list-inside space-y-1 text-sm">
          <li>Go to the Cloudflare dashboard → Workers &amp; Pages → bishopric-hub → Settings → Environment Variables.</li>
          <li>Add a secret variable named <code className="bg-gray-100 px-1 rounded">RECOVERY_KEY</code> with a strong value you will remember (e.g. a passphrase).</li>
          <li>Redeploy so the variable takes effect.</li>
        </ol>
        <p><strong>When locked out, run this command from any terminal:</strong></p>
        <pre className="bg-gray-100 rounded p-3 text-xs overflow-x-auto whitespace-pre-wrap">{`curl -s -X POST ${window.location.origin}/api/auth/emergency-reset \\
  -H "Content-Type: application/json" \\
  -d '{"email":"YOUR_EMAIL","new_password":"NEW_PASSWORD","recovery_key":"YOUR_RECOVERY_KEY"}'`}</pre>
        <p className="text-sm text-gray-500">Replace the values in caps. A <code className="bg-gray-100 px-1 rounded">{`{"ok":true}`}</code> response means success — log in with your new password.</p>
      </div>
    ),
  },
];

declare const __APP_VERSION__: string;

export default function Help() {
  const { user, selectedHub } = useAuth();
  const isViewer = user?.role === 'viewer';
  const isMusicCoord = /music.?coordinator/i.test(user?.church_role || '');
  // hub='both' users see whichever hub they're currently viewing; single-hub accounts always see their own.
  const effectiveHub = user?.hub === 'both' ? selectedHub : user?.hub;
  const [showFullHistory, setShowFullHistory] = useState(false);

  const sections = isViewer
    ? (isMusicCoord ? VIEWER_SECTIONS : VIEWER_SECTIONS.filter(s => s.title !== 'Music Coordinator — Editing Music'))
    : effectiveHub === 'wc' ? WC_SECTIONS
    : effectiveHub === 'yc' ? YC_SECTIONS
    : effectiveHub === 'cal' && isMusicCoord ? [SACRAMENT_MUSIC_SECTION]
    : FULL_SECTIONS;

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Help</h1>
        <p className="text-sm text-gray-500">Click any section to expand it.</p>
      </div>
      <Accordion sections={sections} />

      <div className="mt-8 border-t border-gray-100 pt-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Version History</h2>
          <button onClick={() => setShowFullHistory(true)} className="text-xs text-blue-600 hover:text-blue-700 font-medium">
            View full history
          </button>
        </div>
        <div className="space-y-4">
          {VersionHistoryList(RECENT_HISTORY_COUNT)}
        </div>
      </div>

      {showFullHistory && (
        <Modal open onClose={() => setShowFullHistory(false)} title="Version History">
          <div className="space-y-4">
            {VersionHistoryList()}
          </div>
        </Modal>
      )}

      <p className="mt-6 text-xs text-gray-500">Build: {__APP_VERSION__}</p>
    </div>
  );
}

const RECENT_HISTORY_COUNT = 3;

function VersionHistoryList(limit?: number) {
  const entries = limit ? VERSION_HISTORY.slice(0, limit) : VERSION_HISTORY;
  return entries.map(({ date, items }) => (
    <div key={date}>
      <p className="text-xs font-semibold text-gray-500 mb-1">{date}</p>
      <ul className="space-y-0.5">
        {items.map(item => (
          <li key={item} className="text-xs text-gray-600 flex gap-2">
            <span className="text-gray-400 shrink-0">·</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  ));
}

