import { useEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { reloadForNewBuild, reloadedRecently } from './lazyWithReload';

// Hub suggestion #46: on iPhone, switching back to Safari often left the hub showing
// an old screen that wouldn't refresh. iOS freezes background tabs (and may restore
// them from its back/forward cache), so timers and fetches stall while away.
// When the page comes back into view:
//   - refetch every query right away;
//   - after a long absence, or if a new version was deployed meanwhile, reload the
//     page — unless someone is typing or has a dialog open, so nothing unsaved is lost.

const LONG_AWAY_MS = 30 * 60 * 1000;
const CHECK_BUILD_AFTER_MS = 60 * 1000;

function isBusy(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return true;
  return !!document.querySelector('[role="dialog"]');
}

const BUILD_SCRIPT = /\/assets\/index-[\w-]+\.js/;

/** True if the server's index.html now loads a different main script than this page did. */
async function newBuildAvailable(): Promise<boolean> {
  const current = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.getAttribute('src');
  if (!current) return false; // dev server: no hashed bundle to compare
  try {
    const res = await fetch('/', { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return false;
    const latest = (await res.text()).match(BUILD_SCRIPT)?.[0];
    return !!latest && !current.endsWith(latest);
  } catch {
    return false;
  }
}

function reload() {
  if (!reloadedRecently()) reloadForNewBuild();
}

export function useResumeRefresh(queryClient: QueryClient) {
  useEffect(() => {
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : 0;

    const resume = async (awayMs: number) => {
      if (awayMs >= LONG_AWAY_MS && !isBusy()) { reload(); return; }
      void queryClient.invalidateQueries();
      if (awayMs >= CHECK_BUILD_AFTER_MS && await newBuildAvailable() && !isBusy()) reload();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt) {
        const away = Date.now() - hiddenAt;
        hiddenAt = 0;
        void resume(away);
      }
    };

    // Restored from Safari's back/forward cache: the page is exactly as it was left,
    // however long ago, so treat it as a long absence.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void resume(LONG_AWAY_MS);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [queryClient]);
}
