// Elders quorum callings the elders quorum handles itself. After the bishopric approves one,
// the elders quorum presidency extends the call, sustains the person in the quorum and sets
// them apart, and releases them there too. None of it happens in sacrament meeting or by
// the bishopric, but the clerk still records it in LCR. The presidency (president and
// counselors) goes through the stake instead; the secretary is handled by the quorum.
// Tested in tests/eqCallings.test.ts.

import { callingGroups } from './callingGroups';

const STAKE_HANDLED = /^elders quorum (president|first counselor|second counselor)$/i;

/** True for a calling the elders quorum extends, sustains, sets apart and releases. */
export function isEldersQuorumHandled(calling: string | null | undefined, organization?: string | null): boolean {
  const name = (calling || '').replace(/\*\*/g, '').trim();
  if (!name || STAKE_HANDLED.test(name)) return false;
  return callingGroups(name, organization || '').includes('Elders Quorum');
}
