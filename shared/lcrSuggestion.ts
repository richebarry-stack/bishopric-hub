/**
 * LCR review suggests Calling Pipeline status changes instead of making them.
 * On a Calling entry, this value means LCR shows the person released and no
 * release entry is tracked; accepting it adds a Release entry.
 */
export const LCR_RELEASED = 'Released in LCR';

/** What the Accept chip says for a suggested status. */
export function suggestionLabel(status: string): string {
  if (status === LCR_RELEASED) return 'Released';
  return status.replace(/^\d+(\.\d+)?\.?\s*/, '');
}
