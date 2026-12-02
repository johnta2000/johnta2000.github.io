import { diffArrays, diffChars } from 'diff';

export const staleAfter = 30 * 60 * 60 * 1000;
export const layoutText = (value: string) => value.replace(/[ \t\r\n\f\u00a0]+/g, ' ').replace(/^ | $/g, '');
const rateSlot = /\b(?:XX\.XX|XX|X)(?=%| billing cycles\b)/;

export function checkedBullets(input: string[]) {
  const bullets = input.map(layoutText);
  if (!bullets.length || bullets.length > 80 || bullets.some(s => !s || s.length > 4000) ||
      bullets.join('').length > 32000) throw Error('Expected a complete, nonempty list of marketing bullets.');
  return bullets;
}

// A rate-only difference still requires evidence. This classification never makes a comparison pass.
function rateValuesOnly(approved: string, live: string) {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let end = 0, pattern = '';
  for (const match of approved.matchAll(new RegExp(rateSlot,'g'))) {
    pattern += escape(approved.slice(end, match.index)) + (match[0].includes('.') ? '\\d+\\.\\d{2}' : '\\d+');
    end = match.index! + match[0].length;
  }
  return end > 0 && new RegExp('^' + pattern + escape(approved.slice(end)) + '$').test(live);
}

export function compareHighlights(reference: string[], observed: string[], withText = true) {
  const approved = checkedBullets(reference), live = checkedBullets(observed);
  const rows: {kind: string; expectedNumber: number | null; liveNumber: number | null;
    parts: {value: string; side: 'both' | 'approved' | 'live'}[]}[] = [];
  let a = 0, b = 0, removed = 0, added = 0, matched = 0;
  function flush() {
    for (let i = 0; i < Math.max(removed, added); i++) {
      const x = i < removed ? approved[a+i] : '', y = i < added ? live[b+i] : '';
      const kind = !x ? 'extra' : !y ? 'missing' : rateValuesOnly(x,y) ? 'rate' : 'changed';
      const parts = withText ? diffChars(x, y, {maxEditLength: 512}) : [];
      rows.push({kind, expectedNumber: x ? a+i+1 : null, liveNumber: y ? b+i+1 : null,
        parts: parts ? parts.map(p => ({value:p.value, side:p.added?'live':p.removed?'approved':'both'})) :
          [{value:x,side:'approved'},{value:y,side:'live'}]});
    }
    a += removed; b += added; removed = added = 0;
  }
  for (const part of diffArrays(approved, live)) {
    if (part.removed) removed += part.count;
    else if (part.added) added += part.count;
    else {
      flush();
      for (const value of part.value) {
        a++; b++;
        if (rateSlot.test(value)) rows.push({kind:'placeholder',expectedNumber:a,liveNumber:b,
          parts:withText?[{value,side:'both'}]:[]});
        else matched++;
      }
    }
  }
  flush();
  const status = rows.some(r => r.kind !== 'rate') ? 'mismatch' : rows.length ? 'rates' : 'match';
  return {status, rows, matched, total: approved.length, liveCount: live.length};
}
