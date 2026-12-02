import { ROOMS, emptyFort, pack, unpack } from './fort.mjs?v=2';
import { openingFort } from './coach.mjs';

const base = new URL('./', location.href).pathname;
const prefix = 'blanket-fort-architects:1:';
const recentKey = prefix + 'recent';
const modes = ['duo','solo'], tools = ['b','p','blanket','move'];
const gameViews = ['build','test','result'];
const idOK = id => typeof id === 'string' && /^[a-z0-9-]{8,64}$/i.test(id);
const pending = new Map();
let recentMemory = null;

export function newFort(room = 0, mode = 'duo', assisted = false) {
  return { view:'build', room, mode, assisted, id:crypto.randomUUID(), fort:assisted ? openingFort(room) : emptyFort(), tool:'b', at:null };
}
export function home(room = 0) { return {view:'home',room}; }
export function address(s) {
  const q = new URLSearchParams();
  if (s.view !== 'home') q.set('view', s.view);
  if (s.room || s.fort) q.set('room', ROOMS[s.room].id);
  if (s.view === 'guide' && s.from) q.set('from', s.from);
  if (s.fort) {
    q.set('mode', s.mode); q.set('fort', s.id); q.set('plan', pack(s.fort));
    if (s.assisted) q.set('help', 'on');
    if (s.tool && s.tool !== 'b') q.set('tool', s.tool);
    if (Number.isInteger(s.at)) q.set('at', String(s.at));
  }
  return base + (q.size ? '?' + q : '');
}
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
const snapKey = s => prefix + [s.id, ROOMS[s.room].id, s.mode, pack(s.fort)].join(':');

export function parse(search, allowNew = true) {
  const q = new URLSearchParams(search), view = q.get('view') || 'home';
  const room = q.has('room') ? ROOMS.findIndex(r => r.id === q.get('room')) : 0;
  const bad = {view:'missing',room:0};
  if (room < 0) return bad;
  if (view === 'home') return home(room);
  const from = q.get('from') || 'home';
  if (view === 'guide' && from === 'home') return {view,room,from};
  if (!(gameViews.includes(view) || (view === 'guide' && gameViews.includes(from)))) return bad;
  const mode = q.get('mode') || 'duo', assisted = q.get('help') === 'on';
  if (!modes.includes(mode)) return bad;
  let id=q.get('fort'), raw=q.get('plan');
  if (id && !idOK(id)) return bad;
  if (id && raw === null) {
    const stored=read(prefix+'latest:'+id);
    if (typeof stored?.search!=='string') return bad;
    const saved=new URLSearchParams(stored.search);
    if (saved.get('fort')!==id || !saved.has('plan')) return bad;
    saved.set('view',view);
    if (q.has('help')) saved.set('help',q.get('help'));
    if (view==='guide') saved.set('from',from);
    return parse(saved,false);
  }
  if (!id && !allowNew) return bad;
  const fort = raw === null ? (assisted ? openingFort(room) : emptyFort()) : unpack(raw,ROOMS[room]);
  if (!fort || ((['test','result'].includes(view) || (view==='guide' && ['test','result'].includes(from))) && !fort.clips)) return bad;
  id ||= crypto.randomUUID();
  const tool=q.get('tool')||'b', a=q.get('at');
  if (!tools.includes(tool)) return bad;
  const at = a !== null && /^[0-4]$/.test(a) && ['blanket','move'].includes(tool) && fort.stacks[Number(a)] ? Number(a) : null;
  return {view,room,mode,id,fort,tool,at,assisted,from:view==='guide'?from:undefined};
}
const onlySearch = s => address(s).slice(base.length);
export function checkpoint(s, undo) {
  return { id:s.id, plan:pack(s.fort), undo:undo.slice(-32) };
}
export function undoFor(s) {
  if (!s.fort) return [];
  const saved=pending.get(snapKey(s))?.data || read(snapKey(s));
  for (const v of [history.state,saved]) {
    if (v?.id===s.id && v.plan===pack(s.fort) && Array.isArray(v.undo)) {
      return v.undo.slice(-32).filter(raw=>unpack(raw,ROOMS[s.room]));
    }
  }
  return [];
}
export function hasSnapshot(s) {
  const key=snapKey(s);
  return pending.has(key) || Boolean(read(key));
}
function storeRecord(entry) {
  const raw=JSON.stringify(entry.data);
  localStorage.setItem(entry.key,raw); // Different layouts are separate recoverable snapshots.
  localStorage.setItem(prefix+'latest:'+entry.data.id,raw);
  localStorage.setItem(recentKey,raw);
}
export function saveFort(s, undo) {
  const data={...checkpoint(s,undo),search:onlySearch(s)};
  const entry={key:snapKey(s),data};
  recentMemory=data;
  try { storeRecord(entry); pending.delete(entry.key); }
  catch { pending.set(entry.key,entry); }
}
export function recentFort() {
  const saved=pending.size ? recentMemory : read(recentKey) || recentMemory;
  if (typeof saved?.search!=='string') return null;
  const s=parse(saved.search,false);
  return s.fort && s.id===saved.id ? s : null;
}
export function pendingFort() {
  const last=[...pending.values()].at(-1);
  return last ? parse(last.data.search,false) : null;
}
export function retrySaves() {
  // Retry in edit order so the newest successful snapshot is the resume target.
  const latest=recentMemory;
  try {
    for(const [key,entry] of pending) { storeRecord(entry); pending.delete(key); }
    if(latest) localStorage.setItem(recentKey,JSON.stringify(latest));
  } catch { /* The pending entry keeps its complete recoverable link. */ }
}
