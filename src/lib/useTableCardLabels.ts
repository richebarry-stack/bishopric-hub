import { useEffect } from 'react';

/** Copies each column's header text onto its cells as data-label, for tables marked .cards-sm,
 *  so the phone card layout (index.css) can show "Status  Sustained" on each line. Watches the
 *  page for new rows, so pages don't have to label cells themselves. */
export function labelCardTables(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>('table.cards-sm').forEach(table => {
    const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
    if (!headRow) return;
    const labels: string[] = [];
    for (const th of Array.from(headRow.cells)) {
      const text = (th.textContent || '').replace(/[^\p{L}\p{N}\s&/.,()#'’-]/gu, '').replace(/\s+/g, ' ').trim();
      for (let i = 0; i < (th.colSpan || 1); i++) labels.push(text);
    }
    for (const body of Array.from(table.tBodies)) {
      for (const row of Array.from(body.rows)) {
        let col = 0;
        for (const cell of Array.from(row.cells)) {
          const span = cell.colSpan || 1;
          if (span >= labels.length && labels.length > 1) {
            if (!cell.hasAttribute('data-full')) cell.setAttribute('data-full', '');
            cell.removeAttribute('data-label');
          } else {
            const label = labels[col] || '';
            if (label) { if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label); }
            else if (cell.hasAttribute('data-label')) cell.removeAttribute('data-label');
          }
          col += span;
        }
      }
    }
  });
}

export function useTableCardLabels() {
  useEffect(() => {
    let frame = 0;
    const run = () => { frame = 0; labelCardTables(document); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(run); };
    run();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);
}
