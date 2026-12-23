// A "Text" button: opens the phone's own messaging app with the numbers and a message
// filled in. The hub sends nothing itself. Who's on the text follows shared/textRecipients.ts:
// youth and children are never texted alone; both parents go on it, listed first.
import { useMemo, useState } from 'react';
import { useTable } from '../lib/useTable';
import { useAuth } from '../lib/auth';
import { buildNameIndex, matchMember } from '../lib/nameMatch';
import type { WardMember, SacramentTheme } from '../lib/api';
import { planText, smsLink, suggestedMessage, upcomingMeetingDate, whichMeeting, type TextPlan, type TextPurpose, type TextRecipient } from '../../shared/textRecipients';
import { stripBold } from '../lib/richText';
import { toast } from '../lib/toast';
import Modal from './Modal';

export type { TextPurpose };

const todayIso = () => new Date().toLocaleDateString('en-CA');
// iPhones, iPads and Macs use a different sms: link for group texts than Android.
const isApple = () => /iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(navigator.userAgent);

/** The Text button for one person, found by roster id or else by name. */
export default function TextButton({ memberId, name, purpose, className = '' }: {
  memberId?: number | null; name?: string | null; purpose: TextPurpose; className?: string;
}) {
  const { rows: members } = useTable<WardMember>('ward-members');
  const index = useMemo(() => buildNameIndex(members.filter(m => m.active)), [members]);
  const member = memberId ? members.find(m => m.id === memberId) : matchMember(index, stripBold(name || '').trim());
  const plan = useMemo(() => member ? planText(member, members, todayIso()) : null, [member, members]);
  const [open, setOpen] = useState(false);
  if (!member || !plan) return null;

  if (plan.blocked) {
    return (
      <span title={`Can’t text: ${plan.blocked}`} onClick={e => e.stopPropagation()}
        className={`inline-flex items-center gap-1 text-xs text-gray-400 cursor-help ${className}`}>
        <i className="ti ti-message-off" aria-hidden="true" /> No number
      </span>
    );
  }
  return (
    <>
      <button type="button" onClick={e => { e.stopPropagation(); setOpen(true); }}
        title={plan.needsParent ? 'Text, with their parents' : 'Text'}
        className={`inline-flex items-center gap-1 text-xs text-blue-700 hover:underline ${className}`}>
        <i className="ti ti-message" aria-hidden="true" /> Text
      </button>
      {open && <TextModal plan={plan} memberFirst={(member.preferred_first_name || member.first_name || '').trim()} memberId={member.id} purpose={purpose} onClose={() => setOpen(false)} />}
    </>
  );
}

function TextModal({ plan, memberId, memberFirst, purpose, onClose }: {
  plan: TextPlan; memberId: number; memberFirst: string; purpose: TextPurpose; onClose: () => void;
}) {
  const { user } = useAuth();
  const { rows: themes } = useTable<SacramentTheme>('sacrament-themes', { enabled: purpose === 'prayer' });
  const [chosen, setChosen] = useState<number[]>(plan.recipients.map(r => r.id));
  const meetingDate = upcomingMeetingDate(themes);
  // The suggestion follows the meeting date (which needs the "no meeting" Sundays loaded) until it's edited.
  const [draft, setDraft] = useState<string | null>(null);
  const [sayWho, setSayWho] = useState(true);
  const picked = plan.recipients.filter(r => chosen.includes(r.id));
  // Follows who's on the text: the youth asked directly (parents included for awareness), or their parents asked.
  const message = draft ?? suggestedMessage({
    purpose, recipients: picked, needsParent: plan.needsParent, memberId, memberFirst,
    sender: user?.name || '', meeting: whichMeeting(meetingDate), sayWho,
  });
  const hasOwnPhone = plan.recipients.some(r => r.id === memberId);
  const parentsLeft = picked.filter(r => r.isParent).length;

  // A minor's text always keeps at least one parent; the person being asked can be left off.
  const canRemove = (r: TextRecipient) => !plan.needsParent || !r.isParent || parentsLeft > 1;
  const toggle = (r: TextRecipient) => setChosen(c => c.includes(r.id) ? (canRemove(r) ? c.filter(x => x !== r.id) : c) : [...c, r.id]);
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied.`); } catch { toast.error('Couldn’t copy. Select the text and copy it instead.'); }
  };
  const ready = picked.length > 0 && (!plan.needsParent || parentsLeft > 0);

  return (
    <div onClick={e => e.stopPropagation()}>
      <Modal open onClose={onClose} title="Send a text">
        <div className="space-y-3">
          {plan.needsParent && (
            <p className="text-sm text-gray-600">
              {hasOwnPhone
                ? `${memberFirst} is under 18, so their parents are on the text too, for awareness. You can take one parent off, but not both, or take ${memberFirst} off to ask just the parents.`
                : `${memberFirst} has no phone number on file, so this asks their parents. You can take one parent off, but not both.`}
            </p>
          )}
          <fieldset>
            <legend className="text-xs font-bold uppercase tracking-wide text-gray-500">To</legend>
            <div className="mt-1 space-y-1">
              {plan.recipients.map(r => (
                <label key={r.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={chosen.includes(r.id)} disabled={chosen.includes(r.id) && !canRemove(r)} onChange={() => toggle(r)} />
                  <span className="text-gray-900">{r.name}</span>
                  {r.isParent && <span className="text-xs text-gray-500">parent</span>}
                  <span className="ml-auto text-xs text-gray-500">{r.phone}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={sayWho} onChange={e => { setSayWho(e.target.checked); setDraft(null); }} />
            Say who it’s from (“It’s {user?.name || 'your name'} from the ward…”)
          </label>
          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-gray-500">Message</span>
            <textarea rows={5} value={message} onChange={e => setDraft(e.target.value)}
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
          </label>
          <p className="text-xs text-gray-500">This opens your phone’s messaging app; the hub doesn’t send anything. Check the To line there before you send, since some phones handle group texts differently. Keep private details, like the reason for an interview, out of the text.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => copy(picked.map(r => r.phone).join(', '), 'Numbers')} className="btn btn-secondary btn-sm">Copy numbers</button>
            <button type="button" onClick={() => copy(message, 'Message')} className="btn btn-secondary btn-sm">Copy message</button>
            {ready
              ? <a href={smsLink(picked.map(r => r.phone), message, isApple())} onClick={onClose} className="btn btn-primary btn-sm">Open in Messages</a>
              : <button type="button" disabled className="btn btn-primary btn-sm">Open in Messages</button>}
          </div>
        </div>
      </Modal>
    </div>
  );
}
