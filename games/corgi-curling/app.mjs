import { NAMES, STEP, TILE, canToot, clamp, defaultAim, emergencyToot, flicksInRound, nextRound, pepperAim, restoreMatch, throwDog, tick, totals, turn } from './engine.mjs?v=5';
import { CLASSIC_LINEUP, HOUSE_MIX, ROUNDS, shuffledLineup, stageFor } from './stages.mjs?v=5';
import { readSetup, renderStagePicker, setupFields } from './stage-picker.mjs?v=5';
import { createRink } from './rink.mjs?v=5';
import { portrait } from './plush.mjs?v=4';
import { mountCover } from './cover.mjs?v=4';
import * as matches from './matches.mjs?v=5';
import { audible, musicEnabled, playSound, refreshAudioPreference, setMusicActive, toggle as toggleEffects, toggleMusic, wake } from './audio.mjs?v=6';

const $ = id => document.getElementById(id);
const board = createRink($('rink'));
const views = ['home', 'stages', 'play', 'rules', 'recap', 'missing'];
const base = new URL('./', location.href);
let view = '', record, setup, aim, drag, puff, recapRound, finalScore, handle = 0;
let previousFrame = 0, debt = 0, cpuAt = 0, lastSaved = 0, lastBonk = 0, lastAimKey = '';

function url(viewName = 'home', fields = {}) {
  const u = new URL(base);
  if (viewName !== 'home') u.searchParams.set('view', viewName);
  for (const [key, value] of Object.entries(fields)) if (value != null) u.searchParams.set(key, value);
  return u.pathname + u.search;
}
function matchUrl(name, entry = record, extra = {}) { return url(name, { match: entry.game.id, ...extra }); }
function setupUrl(mode, stages, slot = 0) { return url('stages', setupFields(mode, stages, slot)); }
function activeMatchLink(entry) {
  if (entry.game.phase !== 'scored') return matchUrl('play', entry);
  if (entry.game.ends.length === ROUNDS) return matchUrl('result', entry);
  return matchUrl('round', entry, { round: entry.game.round + 1 });
}
function warning(entry = matches.unsaved()) {
  $('save-warning').hidden = !entry;
  if (!entry) return;
  if (entry === record && entry.conflict) setMusicActive(false);
  $('save-message').textContent = entry.conflict
    ? 'This match changed in another tab. Keep your version as a separate match.'
    : 'This browser couldn’t save your match. Your throws are still here. Retry or download a copy before leaving.';
  $('retry-save').textContent = entry.conflict ? 'Save as new match' : 'Retry save';
}
function save() {
  if (record) matches.save(record);
  warning();
}
function stopFrame() {
  cancelAnimationFrame(handle);
  handle = 0; previousFrame = 0; debt = 0; drag = null;
}
function rememberSlide() {
  if (view === 'play' && record?.game.phase === 'sliding' && !record.conflict) save();
}
function go(path) {
  const target = new URL(path, location.href);
  if (target.href === location.href) return;
  rememberSlide();
  history.pushState({}, '', target);
  route(true);
}
function show(which) {
  view = which;
  for (const name of views) $(name).hidden = name !== which;
  document.body.classList.toggle('playing', which === 'play');
  setMusicActive(which === 'play' && record.game.phase !== 'scored' && !record.conflict);
}
function unavailable(message, stageMode = null) {
  show('missing');
  $('missing-text').textContent = message;
  $('missing').querySelector('h1').textContent = stageMode ? 'Stage selection unavailable' : 'Match unavailable';
  $('missing-action').href = stageMode ? setupUrl(stageMode, HOUSE_MIX) : url();
  $('missing-action').textContent = stageMode ? 'Choose stages' : 'Back to the kitchen';
  $('missing-restore').hidden = Boolean(stageMode);
}
function route(focus = false) {
  stopFrame(); puff = null; lastAimKey = '';
  const q = new URLSearchParams(location.search);
  const requested = q.get('view') || 'home';
  const editingLineup = view === 'stages' && requested === 'stages';
  record = matches.read(q.get('match'));
  setup = null;
  $('help-link').href = url('rules');
  $('help-link').hidden = requested === 'rules';
  if (requested === 'rules') {
    show('rules');
    const from = ['play', 'round', 'result'].includes(q.get('from')) ? q.get('from') : 'play';
    $('rules-return').href = record ? matchUrl(from, record, from === 'round' ? { round: q.get('round') } : {}) : url();
    $('rules-return').textContent = record ? 'Back to match' : 'Back to the kitchen';
    if (q.get('from') === 'stages') {
      const picks = readSetup(q);
      if (picks) {
        $('rules-return').href = setupUrl(picks.mode, picks.stages, picks.slot);
        $('rules-return').textContent = 'Back to stages';
      }
    }
    $('download-current').hidden = !record;
    $('import-status').textContent = '';
  } else if (requested === 'home') {
    show('home');
    for (const mode of ['duo', 'solo']) $('start-' + mode).href = setupUrl(mode, matches.preferredStages(mode));
    const last = matches.read(matches.recent());
    $('resume').hidden = !last;
    if (last) {
      $('resume').href = activeMatchLink(last);
      $('resume').textContent = last.game.ends.length === ROUNDS ? 'View last match' : 'Resume match';
    }
  } else if (requested === 'stages') {
    setup = readSetup(q);
    if (setup) {
      show('stages');
      const { mode, stages, slot } = setup;
      if (!q.has('stages')) history.replaceState({}, '', setupUrl(mode, stages, slot));
      renderStagePicker(setup, setupUrl);
      $('stage-save-note').hidden = matches.rememberStages(mode, stages);
      $('help-link').href = url('rules', { from: 'stages', ...setupFields(mode, stages, slot) });
    } else unavailable('This stage link is incomplete or invalid. Pick three rinks for a new match.', q.get('mode') === 'solo' ? 'solo' : 'duo');
  } else if (!record) {
    unavailable('Matches are saved on the device where you play. Open this link in the original browser, or restore a downloaded match.');
  } else {
    const g = record.game;
    const round = Number(q.get('round') || g.round + 1);
    $('help-link').href = matchUrl('rules', record, { from: requested, round: requested === 'round' ? round : null });
    if (requested === 'play') {
      show('play'); updateTurn(); draw(); schedule();
    } else if (requested === 'round' && Number.isInteger(round) && round >= 1 && round <= g.ends.length) {
      show('recap'); recapRound = round; finalScore = false; renderRecap();
    } else if (requested === 'result' && g.ends.length === ROUNDS) {
      show('recap'); recapRound = ROUNDS; finalScore = true; renderRecap();
    } else {
      unavailable('This scorecard isn’t ready yet. Resume your match from the kitchen to keep playing.');
    }
  }
  warning();
  if (focus && !editingLineup) {
    $(view).querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function isCPU() { return record.game.mode === 'solo' && turn(record.game) === 1; }
function meter() {
  const percent = Math.round(aim.power * 100);
  $('power-value').textContent = percent + '%';
  $('power').querySelector('i').style.width = percent + '%';
}
function updateTurn() {
  const g = record.game, side = turn(g), name = NAMES[side], computer = isCPU();
  const points = totals(g);
  $('score-0').textContent = points[0]; $('score-1').textContent = points[1];
  $('side-0').textContent = g.mode === 'solo' ? 'You' : 'Player 1';
  $('side-1').textContent = g.mode === 'solo' ? 'Computer' : 'Player 2';
  $('stage-label').textContent = stageFor(g).name;
  $('round-label').textContent = 'Round ' + (g.round + 1) + ' / ' + ROUNDS;
  const which = g.phase === 'aim' ? g.dogs.length + 1 : g.dogs.length;
  const totalFlicks = flicksInRound(g);
  $('throw-label').textContent = 'Flick ' + which + ' / ' + totalFlicks;
  const k = [g.id, g.round, g.dogs.length, g.phase].join('-');
  if (k !== lastAimKey) {
    aim = g.aim ? { ...g.aim } : defaultAim(g); cpuAt = performance.now() + 950; lastAimKey = k;
  }
  const aiming = g.phase === 'aim';
  const sliding = g.phase === 'sliding';
  $('power').hidden = !aiming || computer;
  meter();
  const button = $('shot-action');
  button.classList.toggle('toot', sliding && !computer);
  button.disabled = false;
  if (aiming) {
    $('turn-label').textContent = name + '’s flick ' + Math.ceil(which / 2) + ' of ' + (totalFlicks / 2);
    const handoff = g.mode === 'duo' && g.dogs.length ? 'Pass to Player ' + (side + 1) + '. ' : '';
    $('turn-hint').textContent = computer ? 'He’s eyeing the sunny spot.' : handoff + 'Swipe toward the sunbeam. Longer goes farther.';
    button.textContent = computer ? 'Pepper’s turn' : 'Flick ' + name;
    button.disabled = computer;
  } else if (sliding) {
    $('turn-label').textContent = name + ' is sliding!';
    $('turn-hint').textContent = computer ? 'Let’s see where he lands.' : g.toots[side] ? 'Call Pee for a puff toward the sunbeam.' : 'Pee has used this side’s toot.';
    button.textContent = computer ? 'Pepper’s turn' : g.toots[side] ? 'Emergency toot!' : 'Toot used';
    button.disabled = computer || !canToot(g);
    if (!computer && g.toots[side] && button.disabled) $('turn-hint').textContent = 'Waiting for the other corgis to settle.';
  } else {
    $('turn-label').textContent = 'Round complete';
    $('turn-hint').textContent = 'All ' + g.dogs.length + ' corgis have landed.';
    button.textContent = 'Round score';
  }
}
function draw() {
  if (view === 'play' && record) board.draw(record.game, aim, Boolean(drag), puff, performance.now());
}
function schedule() {
  if (!handle && view === 'play' && !document.hidden && !record?.conflict) handle = requestAnimationFrame(frame);
}
function launch(angle, power) {
  if (!record || record.conflict || !throwDog(record.game, angle, power)) return;
  drag = null; debt = 0; previousFrame = 0; lastSaved = performance.now();
  playSound('slide'); save(); updateTurn(); draw(); schedule();
}
function toot() {
  if (record.conflict || !emergencyToot(record.game)) return;
  const dog = record.game.dogs.at(-1);
  puff = { x: dog.x, y: dog.y, until: performance.now() + 950 };
  playSound('toot'); save(); updateTurn(); draw(); schedule();
}
function frame(now) {
  handle = 0;
  if (view !== 'play' || document.hidden || record.conflict) return;
  const g = record.game;
  if (g.phase === 'aim' && isCPU() && now >= cpuAt) {
    const choice = pepperAim(g);
    launch(choice.angle, choice.power);
  }
  if (g.phase === 'sliding') {
    const dt = previousFrame ? Math.min((now - previousFrame) / 1000, .075) : 0;
    debt += dt;
    while (debt >= STEP && g.phase === 'sliding') {
      const hit = tick(g);
      if (hit && now - lastBonk > 85) { playSound(hit); lastBonk = now; }
      debt -= STEP;
    }
    if (g.phase !== 'sliding') {
      save(); updateTurn(); draw();
      if (g.phase === 'scored') {
        playSound('win'); go(matchUrl('round', record, { round: g.round + 1 })); return;
      }
    } else {
      const tootDisabled = !canToot(g);
      if (!isCPU() && $('shot-action').disabled !== tootDisabled) updateTurn();
      if (isCPU() && g.toots[1]) {
        const dog = g.dogs.at(-1), target = stageFor(g).target;
        if (dog.x > 310 && dog.x < target.x && Math.abs(dog.y - target.y) > 80 && Math.hypot(dog.vx, dog.vy) < 205) toot();
      }
      if (now - lastSaved >= 460) { lastSaved = now; save(); }
    }
  }
  previousFrame = now; draw();
  if (puff && now >= puff.until) puff = null;
  if (g.phase === 'sliding' || (g.phase === 'aim' && isCPU()) || puff) schedule();
}

function link(label, href, style) {
  const a = document.createElement('a');
  a.href = href; a.dataset.nav = ''; a.className = style; a.textContent = label; return a;
}
function action(label, callback) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'button primary'; b.textContent = label;
  b.addEventListener('click', callback); return b;
}
function resultTable(headings, rows) {
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const label of headings) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = label; head.append(th); }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) {
      const td = tr.insertCell();
      if (value instanceof Node) td.append(value); else td.textContent = value;
    }
  }
  $('result-stats').replaceChildren(table);
}
function renderRecap() {
  const g = record.game;
  const points = totals(g, recapRound);
  const end = g.ends[recapRound - 1];
  const winner = finalScore ? (points[0] === points[1] ? null : Number(points[1] > points[0])) : end.winner;
  const art = $('result-art'); art.replaceChildren();
  for (const side of winner == null ? [0, 1] : [winner]) {
    const canvas = document.createElement('canvas'); canvas.width = 220; canvas.height = 220;
    portrait(canvas, side ? 'pepper' : 'pepsi', true); art.append(canvas);
  }
  $('result-kicker').textContent = finalScore ? 'Final score' : 'Round ' + recapRound + ' · ' + stageFor(g, recapRound - 1).name;
  $('result-heading').textContent = winner === null ? 'A shared sunbeam!' : NAMES[winner] + (finalScore ? ' wins the match!' : ' takes the point!');
  $('result-detail').textContent = finalScore ? 'One sunny patch. Two very deserving loaves.' :
    winner === null ? 'Their noses landed in a dead heat. Neither side scores this round.' : 'The closest loaf gets the sunny spot.';
  const choices = $('result-actions'); choices.replaceChildren();
  if (finalScore) {
    const rows = g.ends.map((e, i) => [link('Round ' + (i + 1), matchUrl('round', record, { round: i + 1 }), ''), stageFor(g, i).name, Number(e.winner === 0), Number(e.winner === 1)]);
    rows.push(['Total', '', ...points]); resultTable(['Round', 'Stage', 'Pepsi', 'Pepper'], rows);
    const lineup = g.stages ?? CLASSIC_LINEUP;
    choices.append(action('Play a rematch', () => start(g.mode, lineup)));
    choices.append(link('Choose new stages', setupUrl(g.mode, lineup), 'button secondary'));
  } else {
    resultTable(['', 'Pepsi', 'Pepper'], [
      ['Closest to center', ...end.distances.map(d => (d / TILE).toFixed(2) + ' tiles')],
      ['Match points', ...points],
    ]);
    if (recapRound === ROUNDS) choices.append(link('Final score', matchUrl('result'), 'button primary'));
    else if (g.round + 1 === recapRound && g.phase === 'scored') choices.append(action('Play round ' + (recapRound + 1), () => {
      if (record.conflict) return;
      if (nextRound(g)) { save(); go(matchUrl('play')); }
    }));
    else choices.append(link(g.ends.length === ROUNDS ? 'Final score' : 'Resume match', activeMatchLink(record), 'button primary'));
  }
  choices.append(link('Back to the kitchen', url(), 'text-link'));
}

function start(mode, stages) {
  wake();
  const entry = matches.create(mode, null, stages);
  go(matchUrl('play', entry));
}
function playerCanAim() { return view === 'play' && record?.game.phase === 'aim' && !record.conflict && !isCPU(); }
function dragAim(event) {
  if (!drag || drag.id !== event.pointerId) return;
  const point = board.pointer(event);
  const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
  drag.valid = dx > 8 && Math.hypot(dx, dy) >= 13;
  if (drag.valid) {
    aim = { angle: clamp(Math.atan2(dy, dx), -1.38, 1.38), power: clamp(Math.hypot(dx, dy) / 210, 0, 1) };
    meter(); draw();
  }
}
$('rink').addEventListener('pointerdown', event => {
  if (!playerCanAim() || event.button !== 0 || !event.isPrimary) return;
  event.preventDefault(); wake(); $('rink').focus({ preventScroll: true });
  drag = { id: event.pointerId, start: board.pointer(event), valid: false, original: { ...aim } };
  $('rink').setPointerCapture(event.pointerId);
});
$('rink').addEventListener('pointermove', dragAim);
$('rink').addEventListener('pointerup', event => {
  if (!drag || drag.id !== event.pointerId) return;
  dragAim(event);
  const gesture = drag; drag = null;
  if (gesture.valid) launch(aim.angle, aim.power);
  else { aim = gesture.original; meter(); draw(); }
});
function cancelDrag() {
  if (drag) { aim = drag.original; drag = null; meter(); draw(); }
}
$('rink').addEventListener('pointercancel', cancelDrag);
$('rink').addEventListener('lostpointercapture', cancelDrag);
$('shot-action').addEventListener('click', () => {
  wake();
  if (record.conflict) return;
  if (record.game.phase === 'scored') go(matchUrl('round', record, { round: record.game.round + 1 }));
  else if (playerCanAim()) launch(aim.angle, aim.power);
  else if (!isCPU()) toot();
});
window.addEventListener('keydown', event => {
  if (view !== 'play' || event.metaKey || event.altKey || event.ctrlKey ||
    (event.target.closest?.('button,a,input') && event.code === 'Space')) return;
  if (event.code === 'KeyT' && record.game.phase === 'sliding' && !isCPU()) { event.preventDefault(); wake(); toot(); return; }
  if (!playerCanAim()) return;
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(event.code)) return;
  event.preventDefault(); wake();
  if (event.code === 'Space') { if (!event.repeat) launch(aim.angle, aim.power); return; }
  if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') aim.angle = clamp(aim.angle + (event.code === 'ArrowRight' ? .035 : -.035), -1.38, 1.38);
  else aim.power = clamp(aim.power + (event.code === 'ArrowUp' ? .025 : -.025), 0, 1);
  record.game.aim = { ...aim };
  save(); meter(); draw();
});

function updateAudioButton(id, label, enabled, icon) {
  const button = $(id);
  if (!button) return;
  button.setAttribute('aria-pressed', String(enabled));
  button.title = (enabled ? 'Mute ' : 'Turn on ') + button.getAttribute('aria-label').toLowerCase();
  button.querySelector('span').textContent = label + (enabled ? ' on' : ' off');
  button.querySelector('use').setAttribute('href', icon);
}
function syncAudioButtons() {
  updateAudioButton('music', 'Music', musicEnabled, musicEnabled ? '#i-music' : '#i-music-off');
  updateAudioButton('sound', 'Effects', audible, audible ? '#i-sound' : '#i-mute');
}
$('sound').addEventListener('click', () => { toggleEffects(); syncAudioButtons(); });
$('music')?.addEventListener('click', () => { toggleMusic(); syncAudioButtons(); });
$('shuffle-stages').addEventListener('click', () => {
  if (setup) go(setupUrl(setup.mode, shuffledLineup(setup.stages), setup.slot));
});
$('start-match').addEventListener('click', () => { if (setup) start(setup.mode, setup.stages); });
document.addEventListener('click', event => {
  const a = event.target.closest?.('a[data-nav]');
  if (!a || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault(); go(a.href);
});
$('retry-save').addEventListener('click', () => {
  const entry = matches.unsaved();
  if (!entry) return;
  if (entry.conflict) {
    const copy = matches.create(entry.game.mode, entry.game);
    if (!copy.dirty) { matches.forgetConflict(entry); go(activeMatchLink(copy)); }
  } else matches.save(entry);
  warning();
});
function download(entry) {
  if (!entry) return;
  const data = URL.createObjectURL(new Blob([JSON.stringify(entry.game)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = data; a.download = 'corgi-curling-' + entry.game.id + '.json';
  a.click(); setTimeout(() => URL.revokeObjectURL(data), 2000);
}
$('export-save').addEventListener('click', () => download(matches.unsaved() || record));
$('download-current').addEventListener('click', () => download(record));
$('import-save').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 128 * 1024) throw new Error();
    const g = restoreMatch(JSON.parse(await file.text()));
    if (!g) throw new Error();
    const entry = matches.create(g.mode, g);
    go(activeMatchLink(entry));
  } catch { $('import-status').textContent = 'That file could not be restored. Choose a Corgi Curling match download.'; }
  event.target.value = '';
});
window.addEventListener('storage', event => {
  if (refreshAudioPreference(event.key)) { syncAudioButtons(); return; }
  const prefix = matches.matchKey('');
  if (!event.key?.startsWith(prefix)) return;
  const entry = matches.read(event.key.slice(prefix.length));
  if (!entry) return;
  const busy = entry === record && view === 'play' && !document.hidden && Boolean(drag || record.game.phase === 'sliding');
  if (matches.receive(entry, event.newValue, busy) && entry === record) route();
  else if (entry.conflict) { stopFrame(); warning(); }
  if (view === 'home') route();
});
window.addEventListener('popstate', () => { rememberSlide(); route(true); });
window.addEventListener('pagehide', () => { setMusicActive(false); rememberSlide(); });
window.addEventListener('pageshow', event => { if (event.persisted) route(); });
window.addEventListener('beforeunload', e => {
  if (matches.unsaved()) { e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { rememberSlide(); cancelDrag(); stopFrame(); }
  else if (view === 'play') { cpuAt = performance.now() + 600; draw(); schedule(); }
});
window.addEventListener('resize', draw);
window.addEventListener('load', draw);
mountCover($('cover-art'));
for (const canvas of document.querySelectorAll('[data-portrait]')) portrait(canvas, canvas.dataset.portrait);
syncAudioButtons(); route();
