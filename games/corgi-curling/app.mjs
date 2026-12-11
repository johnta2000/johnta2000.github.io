import { COATS, NAMES, STEP, TILE, beginMatch, canToot, clamp, defaultAim, emergencyToot, flicksInRound, nextRound, pepperAim, playerCount, restoreMatch, throwDog, tick, totals, turn, validMode } from './engine.mjs?v=11';
import { CLASSIC_LINEUP, HOUSE_MIX, ROUNDS, shuffledLineup, stageFor } from './stages.mjs?v=7';
import { readSetup, renderStagePicker, setupFields } from './stage-picker.mjs?v=11';
import { createRink } from './rink.mjs?v=11';
import { portrait } from './plush.mjs?v=11';
import { mountCover } from './cover.mjs?v=4';
import * as matches from './matches.mjs?v=11';
import { audible, musicEnabled, playSound, refreshAudioPreference, setMusicActive, toggle as toggleEffects, toggleMusic, wake } from './audio.mjs?v=8';

const $ = id => document.getElementById(id);
const board = createRink($('rink'));
const views = ['home', 'stages', 'play', 'practice-complete', 'rules', 'recap', 'missing'];
const base = new URL('./', location.href);
let view = '', record, setup, aim, drag, puff, recapRound, finalScore, handle = 0;
let previousFrame = 0, debt = 0, cpuAt = 0, lastSaved = 0, lastImpact = -Infinity, lastAimKey = '';

function url(viewName = 'home', fields = {}) {
  const u = new URL(base);
  if (viewName !== 'home') u.searchParams.set('view', viewName);
  for (const [key, value] of Object.entries(fields)) if (value != null) u.searchParams.set(key, value);
  return u.pathname + u.search;
}
function matchUrl(name, entry = record, extra = {}) { return url(name, { match: entry.game.id, ...extra }); }
function setupUrl(mode, stages, slot = 0, difficulty) { return url('stages', setupFields(mode, stages, slot, difficulty)); }
function activeMatchLink(entry) {
  if (entry.game.practice) return matchUrl('practice', entry);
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
function go(path, checkpoint = true) {
  const target = new URL(path, location.href);
  if (target.href === location.href) return;
  if (checkpoint) rememberSlide();
  history.pushState({}, '', target);
  route(true);
}
function show(which) {
  view = which;
  for (const name of views) $(name).hidden = name !== which;
  document.body.classList.toggle('playing', which === 'play');
  $('restart-match').hidden = which !== 'play' && which !== 'recap';
  syncFullscreen();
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
    const from = ['play', 'practice', 'round', 'result'].includes(q.get('from')) ? q.get('from') : 'play';
    $('rules-return').href = record ? matchUrl(from, record, from === 'round' ? { round: q.get('round') } : {}) : url();
    $('rules-return').textContent = record ? 'Back to match' : 'Back to the kitchen';
    if (q.get('from') === 'stages') {
      const picks = readSetup(q);
      if (picks) {
        $('rules-return').href = setupUrl(picks.mode, picks.stages, picks.slot, picks.difficulty);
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
      $('resume').textContent = last.game.practice ? 'Resume practice' : last.game.ends.length === ROUNDS ? 'View last match' : 'Resume match';
    }
  } else if (requested === 'stages') {
    setup = readSetup(q);
    if (setup) {
      show('stages');
      const { mode, stages, slot, difficulty } = setup;
      if (!q.has('stages')) history.replaceState({}, '', setupUrl(mode, stages, slot, difficulty));
      renderStagePicker(setup, setupUrl);
      $('stage-save-note').hidden = matches.rememberStages(mode, stages);
      $('help-link').href = url('rules', { from: 'stages', ...setupFields(mode, stages, slot, difficulty) });
    } else {
      const mode = q.get('mode');
      unavailable('This stage link is incomplete or invalid. Pick three rinks for a new match.', validMode(mode) ? mode : 'duo');
    }
  } else if (!record) {
    unavailable('Matches are saved on the device where you play. Open this link in the original browser, or restore a downloaded match.');
  } else {
    const g = record.game;
    const round = Number(q.get('round') || g.round + 1);
    $('help-link').href = matchUrl('rules', record, { from: requested, round: requested === 'round' ? round : null });
    if (requested === 'practice' && !g.practice) {
      show('practice-complete');
      $('practice-return').href = activeMatchLink(record);
    } else if (requested === 'play' || requested === 'practice') {
      if (g.practice && requested === 'play') {
        history.replaceState({}, '', matchUrl('practice'));
        $('help-link').href = matchUrl('rules', record, { from: 'practice' });
      }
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
  const players = playerCount(g.mode);
  const points = totals(g);
  const play = $('play');
  play.classList.toggle('group-play', players > 2);
  play.classList.toggle('practice-play', Boolean(g.practice));
  play.querySelector('.scoreboard').style.setProperty('--players', players);
  play.querySelector('h1').textContent = g.practice ? 'Practice round' : 'Corgi Curling match';
  for (const [i, name] of NAMES.entries()) {
    const team = $('team-' + i);
    team.hidden = i >= players;
    team.classList.toggle('active-team', g.phase !== 'scored' && side === i);
    team.setAttribute('role', 'group');
    team.setAttribute('aria-label', name + (g.practice || i >= players ? '' : ', ' + points[i] + ' points'));
    $('score-' + i).textContent = points[i] ?? 0;
  }
  $('side-0').textContent = g.mode === 'solo' ? 'You' : 'Player 1';
  $('side-1').textContent = g.mode === 'solo' ? 'Computer' : 'Player 2';
  $('stage-label').textContent = stageFor(g).name;
  $('round-label').textContent = g.practice ? 'Practice' : 'Round ' + (g.round + 1) + ' / ' + ROUNDS;
  if (g.difficulty === 'hard') $('round-label').textContent += ' · Hard';
  $('skip-practice').hidden = !g.practice || g.phase === 'scored';
  const which = g.phase === 'aim' ? g.dogs.length + 1 : g.dogs.length;
  const totalFlicks = flicksInRound(g);
  $('throw-label').textContent = 'Flick ' + which + ' / ' + totalFlicks;
  const k = [g.id, g.round, g.dogs.length, g.phase].join('-');
  if (k !== lastAimKey) {
    aim = g.aim ? { ...g.aim } : defaultAim(g);
    if (!g.aim && g.difficulty === 'hard' && !computer) aim.angle = 0;
    cpuAt = performance.now() + 950; lastAimKey = k;
  }
  const aiming = g.phase === 'aim';
  const sliding = g.phase === 'sliding';
  $('power').hidden = !aiming || computer;
  meter();
  const button = $('shot-action');
  const tootButton = $('toot-action');
  tootButton.disabled = computer || !canToot(g);
  button.disabled = !aiming || computer;
  button.textContent = 'Flick';
  button.setAttribute('aria-label', 'Flick ' + name);
  if (aiming) {
    $('turn-label').textContent = g.practice ? name + '’s practice flick' :
      name + '’s flick ' + Math.ceil(which / players) + ' of ' + (totalFlicks / players);
    const handoff = g.mode !== 'solo' && g.dogs.length ? 'Pass to Player ' + (side + 1) + '. ' : '';
    $('turn-hint').textContent = computer ? 'He’s eyeing the sunny spot.' : handoff + 'Swipe toward the sunbeam. Longer goes farther.';
  } else if (g.landingSteps) {
    $('turn-label').textContent = name + ' landed!';
    $('turn-hint').textContent = which === totalFlicks ? 'Last flick of the round.' : 'Next up: ' + NAMES[(side + 1) % players] + '.';
  } else if (sliding) {
    $('turn-label').textContent = name + ' is sliding!';
    $('turn-hint').textContent = computer ? 'Let’s see where he lands.' : g.toots[side] ? 'Call Pee for a puff toward the sunbeam.' : 'Pee has used this side’s toot.';
    if (!computer && g.toots[side] && tootButton.disabled) $('turn-hint').textContent = 'Waiting for the other corgis to settle.';
  } else {
    $('turn-label').textContent = g.practice ? 'Practice complete' : 'Round complete';
    $('turn-hint').textContent = g.practice ? 'Round 1 starts fresh, including your emergency toot.' : 'All ' + g.dogs.length + ' corgis have landed.';
    button.textContent = g.practice ? 'Start round 1' : 'Round score';
    button.removeAttribute('aria-label');
    button.disabled = false;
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
  lastImpact = -Infinity;
  playSound('flick'); save(); updateTurn(); draw(); schedule();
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
    const alreadyLanded = Boolean(g.landingSteps);
    const dt = previousFrame ? Math.min((now - previousFrame) / 1000, .075) : 0;
    debt += dt;
    while (debt >= STEP && g.phase === 'sliding') {
      const hit = tick(g);
      if (hit && now - lastImpact > 60) { playSound(hit); lastImpact = now; }
      debt -= STEP;
    }
    if (g.phase !== 'sliding') {
      save(); updateTurn(); draw();
      if (g.phase === 'scored') {
        if (g.practice) { setMusicActive(false); return; }
        playSound('win'); go(matchUrl('round', record, { round: g.round + 1 })); return;
      }
    } else if (g.landingSteps) {
      if (!alreadyLanded) { save(); updateTurn(); }
    } else {
      const tootDisabled = !canToot(g);
      if (!isCPU() && $('toot-action').disabled !== tootDisabled) updateTurn();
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
  const top = Math.max(...points);
  const closest = Math.min(...end.distances);
  const leaders = finalScore ? points.flatMap((score, side) => score === top ? [side] : []) :
    end.winner === null ? end.distances.flatMap((distance, side) => distance - closest < .25 ? [side] : []) : [end.winner];
  const winner = finalScore ? (leaders.length === 1 ? leaders[0] : null) : end.winner;
  const names = NAMES.slice(0, points.length);
  $('recap').classList.toggle('group-result', names.length > 2);
  const art = $('result-art'); art.replaceChildren();
  for (const side of leaders) {
    const canvas = document.createElement('canvas'); canvas.width = 220; canvas.height = 220;
    portrait(canvas, COATS[side], true); art.append(canvas);
  }
  $('result-kicker').textContent = finalScore ? 'Final score' : 'Round ' + recapRound + ' · ' + stageFor(g, recapRound - 1).name;
  $('result-heading').textContent = winner === null ? 'A shared sunbeam!' : NAMES[winner] + (finalScore ? ' wins the match!' : ' takes the point!');
  $('result-detail').textContent = finalScore ? (winner === null ? 'The tied corgis share the sunny spot.' : 'The top score takes the sunny spot.') :
    winner === null ? 'The closest corgis tied. This round scores zero.' : 'The closest loaf gets the sunny spot.';
  const choices = $('result-actions'); choices.replaceChildren();
  if (finalScore) {
    const rows = g.ends.map((e, i) => [link('Round ' + (i + 1), matchUrl('round', record, { round: i + 1 }), ''), stageFor(g, i).name, ...names.map((_, side) => Number(e.winner === side))]);
    rows.push(['Total', '', ...points]); resultTable(['Round', 'Stage', ...names], rows);
    const lineup = g.stages ?? CLASSIC_LINEUP;
    choices.append(action('Play a rematch', () => start(g.mode, lineup, false, g.difficulty)));
    choices.append(link('Choose new stages', setupUrl(g.mode, lineup, 0, g.difficulty), 'button secondary'));
  } else {
    resultTable(['', ...names], [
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

function start(mode, stages, practice = false, difficulty = 'normal') {
  wake();
  rememberSlide();
  const entry = matches.create(mode, null, stages, practice, difficulty);
  go(activeMatchLink(entry), false);
}
$('restart-match').addEventListener('click', () => {
  if (!record) return;
  const game = record.game;
  start(game.mode, game.stages ?? CLASSIC_LINEUP, Boolean(game.practice), game.difficulty);
});
function startScoredRounds() {
  if (record.conflict || !beginMatch(record.game)) return;
  wake(); save(); go(matchUrl('play'));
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
  event.preventDefault(); $('rink').focus({ preventScroll: true });
  drag = { id: event.pointerId, start: board.pointer(event), valid: false, original: { ...aim } };
  $('rink').setPointerCapture(event.pointerId);
});
$('rink').addEventListener('pointermove', dragAim);
$('rink').addEventListener('pointerup', event => {
  if (!drag || drag.id !== event.pointerId) return;
  dragAim(event);
  const gesture = drag; drag = null;
  if (gesture.valid) { wake(); launch(aim.angle, aim.power); }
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
  if (record.game.practice && record.game.phase === 'scored') startScoredRounds();
  else if (record.game.phase === 'scored') go(matchUrl('round', record, { round: record.game.round + 1 }));
  else if (playerCanAim()) launch(aim.angle, aim.power);
});
$('toot-action').addEventListener('click', () => {
  if (view !== 'play' || isCPU() || record.conflict || !canToot(record.game)) return;
  wake(); toot();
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
const screenRoot = document.documentElement;
function fullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}
function syncFullscreen() {
  const button = $('fullscreen');
  if (!button) return;
  const active = fullscreenActive();
  button.hidden = !active && (view !== 'play' || !(document.fullscreenEnabled || document.webkitFullscreenEnabled));
  const label = active ? 'Exit full screen' : 'Enter full screen';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(active));
  button.title = label;
  button.querySelector('span').textContent = active ? 'Exit full screen' : 'Full screen';
}
$('fullscreen')?.addEventListener('click', async () => {
  $('fullscreen-status').textContent = '';
  try {
    if (fullscreenActive()) await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    else await (screenRoot.requestFullscreen ?? screenRoot.webkitRequestFullscreen).call(screenRoot);
  } catch {
    $('fullscreen-status').textContent = 'Full screen is unavailable in this browser.';
  }
  syncFullscreen(); draw();
});
for (const event of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(event, () => { syncFullscreen(); draw(); });
}
$('sound').addEventListener('click', () => { toggleEffects(); syncAudioButtons(); });
$('music')?.addEventListener('click', () => { toggleMusic(); syncAudioButtons(); });
$('shuffle-stages').addEventListener('click', () => {
  if (setup) go(setupUrl(setup.mode, shuffledLineup(setup.stages), setup.slot, setup.difficulty));
});
$('start-match').addEventListener('click', () => { if (setup) start(setup.mode, setup.stages, true, setup.difficulty); });
$('skip-practice').addEventListener('click', startScoredRounds);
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
if (window.ResizeObserver) new ResizeObserver(draw).observe($('rink'));
window.addEventListener('load', draw);
mountCover($('cover-art'));
for (const canvas of document.querySelectorAll('[data-portrait]')) portrait(canvas, canvas.dataset.portrait);
syncAudioButtons(); route();
