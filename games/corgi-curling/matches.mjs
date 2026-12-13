import { newMatch, restoreMatch, validTheme } from './engine.mjs?v=18';
import { HOUSE_MIX, validLineup } from './stages.mjs?v=5';

const PREFIX = 'corgi-curling-v1:';
const recentKey = PREFIX + 'recent';
const cache = new Map();
let recentId = '';
export const matchKey = id => PREFIX + 'match:' + id;

export function preferredStages(mode) {
  try {
    const ids = JSON.parse(localStorage.getItem(PREFIX + 'stages:' + mode));
    if (validLineup(ids)) return ids;
  } catch { /* Stage choices also travel in the setup link. */ }
  return HOUSE_MIX;
}
export function preferredTheme() {
  try {
    const theme = localStorage.getItem(PREFIX + 'theme');
    if (validTheme(theme)) return theme;
  } catch { /* The setup URL and match also carry the look. */ }
  return 'classic';
}
export function rememberSetup({ mode, stages, theme }) {
  try {
    localStorage.setItem(PREFIX + 'stages:' + mode, JSON.stringify(stages));
    localStorage.setItem(PREFIX + 'theme', theme);
    return true;
  }
  catch { return false; }
}

export function recent() {
  try { return recentId || localStorage.getItem(recentKey); } catch { return recentId; }
}
export function read(id) {
  if (!id || !/^[a-z0-9-]{8,64}$/i.test(id)) return null;
  if (cache.has(id)) return cache.get(id);
  try {
    const raw = localStorage.getItem(matchKey(id));
    const game = restoreMatch(JSON.parse(raw));
    if (game && game.id === id) {
      const entry = { game, raw, dirty: false, conflict: false };
      cache.set(id, entry);
      return entry;
    }
  } catch { /* An unreadable save stays available for recovery in the original storage key. */ }
  return null;
}
export function save(entry) {
  entry.dirty = true;
  const id = entry.game.id;
  recentId = id;
  try {
    const existing = localStorage.getItem(matchKey(id));
    if (existing !== entry.raw) { entry.conflict = true; return false; }
    const raw = JSON.stringify(entry.game);
    localStorage.setItem(matchKey(id), raw);
    entry.raw = raw;
    localStorage.setItem(recentKey, id);
    entry.dirty = false; entry.conflict = false;
    return true;
  } catch { return false; }
}
export function create(mode, previous = null, stages, practice = false, difficulty = 'normal', scoring = 'closest', theme = 'classic') {
  const id = crypto.randomUUID();
  const game = previous ? { ...structuredClone(previous), id } : newMatch(id, mode, stages, practice, difficulty, scoring, theme);
  const entry = { game, raw: null, dirty: true, conflict: false };
  cache.set(id, entry);
  save(entry);
  return entry;
}
export function receive(entry, raw, busy) {
  if (entry.raw === raw) return false;
  if (entry.dirty || busy) { entry.conflict = true; entry.dirty = true; return false; }
  try {
    const updated = restoreMatch(JSON.parse(raw));
    if (updated && updated.id === entry.game.id) {
      entry.raw = raw; entry.game = updated;
      return true;
    }
  } catch { /* Keep the usable in-memory game if another tab provides invalid data. */ }
  entry.conflict = true; entry.dirty = true;
  return false;
}
export function forgetConflict(entry) {
  cache.delete(entry.game.id);
}
export function unsaved() { return [...cache.values()].find(entry => entry.dirty); }
