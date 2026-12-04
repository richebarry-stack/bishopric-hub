import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast } from '../lib/toast';
import { useConfirm } from './ConfirmDialog';
import Modal from './Modal';
import { musicSheetScript } from '../../shared/musicSheetSync';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Sacrament Music: status of the automatic sync from the ward's music Google Sheet,
 *  and (for admins) the script to paste into the sheet. */
export default function MusicSheetSync({ onSynced }: { onSynced?: () => void }) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [showChanges, setShowChanges] = useState(false);
  const [script, setScript] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ['music-sheet-status'], queryFn: () => api.musicSheet.status(), refetchInterval: 5 * 60 * 1000 });
  const status = data?.status;
  const isAdmin = user?.role === 'admin';

  const setUp = async () => {
    if (data?.configured && !(await confirm({ message: 'Make a new script? The script already in the sheet will stop working until you replace it with the new one.' }))) return;
    try {
      const { token, sync_url } = await api.musicSheet.newToken();
      setScript(musicSheetScript(sync_url, token));
      queryClient.invalidateQueries({ queryKey: ['music-sheet-status'] });
      onSynced?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not make the script');
    }
  };

  if (!data || (!data.configured && !isAdmin)) return null;
  return (
    <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <b>Music sheet sync:</b>{' '}
          {!data.configured ? 'not set up yet.'
            : !status ? 'set up, waiting for the sheet’s first sync.'
            : <>last checked {when(status.at)}{status.changed_at ? <>; last filled in {when(status.changed_at)}{status.changes.length ? <> (<button type="button" className="text-blue-600 hover:underline" onClick={() => setShowChanges(v => !v)}>{showChanges ? 'hide' : `${status.changes.length} Sunday${status.changes.length === 1 ? '' : 's'}`}</button>)</> : null}</> : '; nothing new to fill in yet'}.</>}
          {' '}<span className="text-gray-500">Only blank fields on upcoming Sundays are filled in; nothing typed here is overwritten.</span>
        </p>
        {isAdmin && (
          <button type="button" onClick={setUp} className="text-xs text-blue-600 hover:text-blue-700">
            {data.configured ? 'New sheet script' : 'Set up sheet sync'}
          </button>
        )}
      </div>
      {showChanges && status && (
        <ul className="mt-1 text-xs text-gray-600 list-disc pl-5 space-y-0.5">
          {status.changes.map((c, i) => <li key={i}>{c}</li>)}
        </ul>
      )}
      <Modal open={!!script} onClose={() => setScript(null)} title="Set up the music sheet sync">
        <div className="space-y-3 text-sm text-gray-700">
          <ol className="list-decimal pl-5 space-y-1">
            <li>Open the music sheet and choose <b>Extensions › Apps Script</b>.</li>
            <li>Replace everything in the editor with the script below, then click <b>Save</b>.</li>
            <li>Choose <b>setUpMusicSync</b> in the function list at the top and click <b>Run</b>. Approve the Google permissions it asks for.</li>
          </ol>
          <p className="text-gray-500">After that, the sheet sends its year tabs (this year and later) to the hub on every edit and once an hour. This script is shown only once; it includes a private key, so don’t share it.</p>
          <textarea readOnly value={script || ''} className="w-full h-64 font-mono text-xs border border-gray-300 rounded p-2" onFocus={e => e.currentTarget.select()} />
          <div className="flex justify-end gap-2">
            <button type="button" className="px-3 py-1.5 rounded-md border border-gray-300 hover:bg-gray-50"
              onClick={() => { navigator.clipboard.writeText(script || '').then(() => toast.success('Script copied'), () => toast.error('Copy failed; select the text and copy it')); }}>
              Copy script
            </button>
            <button type="button" className="px-3 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700" onClick={() => setScript(null)}>Done</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
