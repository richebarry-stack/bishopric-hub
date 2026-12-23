// Who can use private messages and which hub message boards, shared by the API
// (functions/api/_lib/messaging.ts) and the pages (src/pages/Messages.tsx, MessageBoard.tsx).
// Tested in tests/messaging.test.ts.

export const BOARD_HUBS = ['bh', 'wc', 'yc'] as const;
export type BoardHub = typeof BOARD_HUBS[number];

export const BOARD_NAMES: Record<BoardHub, string> = {
  bh: 'Bishopric',
  wc: 'Ward Council',
  yc: 'Youth Council',
};

interface Account { role?: string | null; hub?: string | null }

/** Every hub user can send and receive private messages; guest accounts can't. */
export function canMessage(user: Account): boolean {
  return !!user.role && user.role !== 'guest';
}

/**
 * The boards an account can open: the same hubs it can open. Bishopric accounts
 * ('both', or the older 'bh') open all three; Ward Council accounts open Ward Council
 * and Youth Council; Youth Council accounts open Youth Council. Calendar accounts and
 * guests have no board.
 */
export function boardHubsFor(user: Account): BoardHub[] {
  if (!canMessage(user)) return [];
  switch (user.hub || 'both') {
    case 'both': case 'bh': return ['bh', 'wc', 'yc'];
    case 'wc': return ['wc', 'yc'];
    case 'yc': return ['yc'];
    default: return [];
  }
}
