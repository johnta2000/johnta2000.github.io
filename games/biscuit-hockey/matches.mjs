import { HEIGHT, WIDTH, WIN, newMatch, strikerTarget } from './hockey.mjs';

const phases = ['serve', 'live', 'goal', 'finished'];
const guests = ['away', 'approach', 'puck', 'exit'];
const root = 'biscuit-hockey:1:';
const pending = new Map();
let mostRecent = null;
const idOK = value => typeof value === 'string' && /^[a-z0-9-]{8,64}$/i.test(value);
const tenths = value => Math.round(value * 10);
const millis = value => Math.round(value * 1000);

// A short portable snapshot includes the live rally, even if a device has
// never opened the game before. Input ownership belongs to the current screen.
export function pack(s) {
  const p = s.puck, d = s.pee;
  const fields = [
    phases.indexOf(s.phase), ...s.scores, s.scorer === null ? 0 : s.scorer + 1, Number(s.lastDogGoal), millis(s.time),
    ...s.paddles.flatMap(pad => [tenths(pad.x), tenths(pad.y)]),
    tenths(p.x), tenths(p.y), tenths(p.vx), tenths(p.vy), millis(p.angle), millis(s.quiet),
    guests.indexOf(d.mode), millis(d.time), tenths(d.x), tenths(d.y), tenths(d.fromX), tenths(d.fromY), d.visits,
  ];
  return '1.' + fields.map(value => value.toString(36)).join('.');
}

export function unpack(raw) {
  if (typeof raw !== 'string' || raw.length > 180 || !/^1(?:\.-?[0-9a-z]{1,6}){23}$/.test(raw)) return null;
  const n = raw.split('.').slice(1).map(part => parseInt(part, 36));
  const [phase, a, b, scored, dogGoal, timer] = n;
  if (!phases[phase] || a < 0 || b < 0 || a > WIN || b > WIN || (a === WIN && b === WIN)) return null;
  if ((phase === 3) !== (Math.max(a, b) === WIN) || scored < 0 || scored > 2 || dogGoal < 0 || dogGoal > 1) return null;
  if ((scored === 0) !== (a + b === 0) || (dogGoal && !scored)) return null;
  if (scored && (scored === 1 ? a : b) === 0) return null;
  if ((phase === 2 && !scored) || (phase === 3 && (scored === 1 ? a : b) !== WIN)) return null;
  if (timer < 0 || timer > 1250 || !guests[n[16]] || n[17] < 0 || n[17] > 17000 || n[22] < 0) return null;
  if (Math.abs(n[12]) > 11301 || Math.abs(n[13]) > 11301 || Math.abs(n[14]) > 6284 || n[15] < 0 || n[15] > 1400) return null;
  if (n[10] < -800 || n[10] > (WIDTH + 80) * 10 || n[11] < 0 || n[11] > HEIGHT * 10) return null;
  if ([18, 20].some(i => n[i] < -800 || n[i] > (WIDTH + 80) * 10) ||
      [19, 21].some(i => n[i] < -800 || n[i] > (HEIGHT + 80) * 10)) return null;
  const s = newMatch();
  for (let i = 0; i < 2; i++) {
    const x = n[6 + i * 2] / 10, y = n[7 + i * 2] / 10;
    const valid = strikerTarget(i, x, y);
    if (valid.x !== x || valid.y !== y) return null;
    Object.assign(s.paddles[i], valid);
  }
  s.phase = phases[phase]; s.scores = [a, b]; s.scorer = scored ? scored - 1 : null;
  s.lastDogGoal = Boolean(dogGoal); s.time = timer / 1000; s.quiet = n[15] / 1000;
  s.puck = { x: n[10]/10, y: n[11]/10, vx: n[12]/10, vy: n[13]/10, angle: n[14]/1000 };
  s.pee = { mode: guests[n[16]], time: n[17]/1000, x: n[18]/10, y: n[19]/10, fromX: n[20]/10, fromY: n[21]/10, visits: n[22] };
  return s;
}

export function freshMatch() { return { id: crypto.randomUUID(), state: newMatch() }; }

export function urlFor(view, match = null, from = 'home') {
  const url = new URL('./', location.href);
  if (view !== 'home') url.searchParams.set('view', view);
  if (view === 'rules' && from !== 'home') url.searchParams.set('from', from);
  if (match) {
    url.searchParams.set('match', match.id);
    url.hash = pack(match.state);
  }
  return url.pathname + url.search + url.hash;
}

function read(key) {
  try { return JSON.parse(localStorage.getItem(root + key)); } catch { return null; }
}

export function parseRoute(href) {
  const url = new URL(href, location.href), q = url.searchParams;
  let view = q.get('view') || 'home', from = q.get('from') || 'home';
  const missing = { view: 'missing', match: null, from: 'home' };
  if (view === 'home') return { view, match: null, from: 'home' };
  if (!['rules', 'play', 'pause', 'result'].includes(view)) return missing;
  if (view !== 'rules') from = 'home';
  if (!['home', 'play', 'pause', 'result'].includes(from)) return missing;
  if (view === 'rules' && from === 'home') return { view, match: null, from };
  const id = q.get('match');
  if (!id && !url.hash && view === 'play') return { view, from, match: freshMatch() };
  if (!idOK(id)) return missing;
  const raw = url.hash ? url.hash.slice(1) : (pending.get(id) || read('match:' + id))?.raw;
  const state = unpack(raw);
  if (!state || ((view === 'result' || from === 'result') && state.phase !== 'finished')) return missing;
  if (state.phase === 'finished') {
    if (view === 'rules') from = 'result'; else view = 'result';
  }
  return { view, from, match: { id, state } };
}

function storeRecord(record) {
  const previous = read('match:' + record.id);
  if (!previous || previous.when <= record.when) localStorage.setItem(root + 'match:' + record.id, JSON.stringify(record));
  const latest = read('recent');
  if (!latest || latest.when <= record.when) localStorage.setItem(root + 'recent', JSON.stringify(record));
}

export function saveMatch(match, view) {
  const record = { id: match.id, raw: pack(match.state), view, when: Date.now() };
  mostRecent = record;
  try { storeRecord(record); pending.delete(record.id); }
  catch { pending.delete(record.id); pending.set(record.id, record); }
}

export function retrySaves() {
  for (const [id, entry] of pending) {
    try { storeRecord(entry); pending.delete(id); } catch { break; }
  }
}
export function pendingSave() { return [...pending.values()].at(-1); }
export function recentMatch() {
  const stored = read('recent');
  const record = mostRecent && (!stored || mostRecent.when >= stored.when) ? mostRecent : stored;
  if (!idOK(record?.id)) return null;
  const state = unpack(record.raw);
  return state ? { id: record.id, state } : null;
}
