import { HEIGHT, NAMES, TICK, WIDTH, newMatch, tick } from './hockey.mjs';
import { freshMatch, parseRoute, pendingSave, recentMatch, retrySaves, saveMatch, unpack, urlFor } from './matches.mjs';
import { createRink, drawBiscuit } from './rink-art.mjs';
import { createControls } from './controls.mjs';
import { audible, playSound, toggleSound, wake } from './sound.mjs';
import { portrait } from '../corgi-curling/plush.mjs?v=4';

const $ = id => document.getElementById(id);
const demo = newMatch(), rink = createRink($('rink'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let view = 'home', from = 'home', match = null;
let raf = 0, clock = null, balance = 0, savedAt = 0, needsSave = false, uiKey = '';
let toastTimer, copyCaller;
const state = () => match?.state || demo;
const visible = (id, show) => { $(id).hidden = !show; };
const inputs = createControls($('rink'), $('table'), {
  state, playing: () => view === 'play',
  begin() {
    if (view === 'home') start();
    if (view === 'play') wake();
    return view === 'play';
  },
  escape() {
    if (!$('copy-box').hidden) { closeCopy(); return true; }
    if (view === 'play') go('pause', match);
    else if (view === 'pause') go('play', match);
    else if (view === 'rules') go(from, match);
    else return false;
    return true;
  },
});

function biscuitIcon(canvas, crest = false) {
  const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  c.clearRect(0, 0, w, h);
  if (crest) {
    c.strokeStyle = '#497469'; c.lineWidth = 4.5; c.lineCap = 'round';
    for (const [x, y, length] of [[9, 30, 22], [4, 42, 20], [14, 54, 14]]) {
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + length, y - 4); c.stroke();
    }
  }
  drawBiscuit(c, w * (crest ? .64 : .5), h * .51, Math.min(w,h) * (crest ? .36 : .34), -.32);
}
biscuitIcon($('crest'), true);
biscuitIcon($('rule-biscuit'));
for (const canvas of document.querySelectorAll('canvas[data-dog]')) portrait(canvas, canvas.dataset.dog);

function draw() {
  if (!['home', 'play', 'pause', 'result'].includes(view)) return;
  rink(state(), { portrait: $('table').classList.contains('portrait'), reduceMotion: reduced.matches, leftHeld: inputs.held(0), rightHeld: inputs.held(1) });
}
function fit() {
  const box = $('space').getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return;
  const vertical = matchMedia('(orientation:portrait)').matches;
  const scale = Math.min(box.width / (vertical ? HEIGHT : WIDTH), box.height / (vertical ? WIDTH : HEIGHT));
  const w = Math.floor(WIDTH * scale), h = Math.floor(HEIGHT * scale);
  if ($('table').classList.contains('portrait') !== vertical) inputs.clear();
  $('table').classList.toggle('portrait', vertical);
  $('sleeve').style.width = w + 'px'; $('sleeve').style.height = h + 'px';
  $('table').style.width = (vertical ? h : w) + 'px'; $('table').style.height = (vertical ? w : h) + 'px';
  $('seat-0').textContent = vertical ? 'Top' : 'Left player';
  $('seat-1').textContent = vertical ? 'Bottom' : 'Right player';
  $('rink').setAttribute('aria-label', vertical ? 'Hockey rink. Pepsi guards the top bed, Pepper guards the bottom.' : 'Hockey rink. Pepsi guards the left bed, Pepper guards the right.');
  draw();
}

function syncSound() {
  const label = audible ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-label', label); $('sound').setAttribute('aria-pressed', String(audible));
  $('sound').querySelector('span').textContent = label;
  $('sound').querySelector('use').setAttribute('href', audible ? '#i-sound' : '#i-mute');
}
$('sound').addEventListener('click', () => { toggleSound(); syncSound(); });
syncSound();

function syncLinks() {
  const source = view === 'rules' ? from : match ? view : 'home';
  $('rules-link').href = urlFor('rules', match, source);
  $('rules-back').href = urlFor(source, match);
  if (match) $('pause').href = urlFor('pause', match);
  if (view === 'pause') $('ticket-primary').href = urlFor('play', match);
}
function keep() {
  if (!match || view === 'missing') return;
  history.replaceState(null, '', urlFor(view, match, from));
  saveMatch(match, view === 'rules' ? from : view);
  savedAt = performance.now(); needsSave = false;
  visible('save-issue', Boolean(pendingSave())); syncLinks();
}
function stop() {
  cancelAnimationFrame(raf); raf = 0; clock = null; balance = 0;
  inputs.clear();
}
function go(next, record = null, { origin = 'home', replace = false } = {}) {
  if (view === 'play' && match && match.state.phase !== 'finished') keep();
  stop();
  view = next; match = record; from = origin;
  history[replace ? 'replaceState' : 'pushState'](null, '', urlFor(view, match, from));
  if (match && view !== 'rules') saveMatch(match, view);
  savedAt = performance.now(); needsSave = false;
  render(true);
}
function start() { wake(); go('play', freshMatch()); }
function restore() {
  stop();
  ({ view, match, from } = parseRoute(location.href));
  if (match && (!location.hash || !new URLSearchParams(location.search).has('match'))) keep();
  savedAt = performance.now(); needsSave = false;
  render(false);
}
function render(focus) {
  const onTable = ['home', 'play', 'pause', 'result'].includes(view);
  visible('game', onTable); visible('rules', view === 'rules'); visible('missing', view === 'missing');
  visible('rules-link', view !== 'rules'); visible('grips', view === 'home');
  visible('start', view === 'home'); visible('pause', view === 'play');
  visible('stoppage', view === 'pause' || view === 'result');
  visible('save-issue', Boolean(pendingSave())); visible('copy-box', false); visible('toast', false);
  $('rink').tabIndex = view === 'play' || view === 'home' ? 0 : -1;
  $('start').href = '?view=play'; syncLinks();
  visible('recent', false);
  if (view === 'home') {
    const old = recentMatch();
    if (old) {
      const over = old.state.phase === 'finished';
      $('recent').textContent = (over ? 'Last result' : 'Resume') + ' · ' + old.state.scores.join('–');
      $('recent').href = urlFor(over ? 'result' : 'pause', old); visible('recent', true);
    }
  }
  if (view === 'pause' || view === 'result') {
    const over = view === 'result', s = state();
    if (over) portrait($('ticket-picture'), s.scorer === 0 ? 'pepsi' : 'pepper', true);
    else biscuitIcon($('ticket-picture'));
    $('ticket-title').textContent = over ? NAMES[s.scorer] + ' wins!' : 'Game paused';
    $('ticket-note').textContent = over ? 'Final score · Pepsi ' + s.scores[0] + ' – ' + s.scores[1] + ' Pepper' : 'Both corgis and the biscuit will pick up here.';
    $('ticket-primary').textContent = over ? 'Play again' : 'Resume play';
    $('ticket-primary').dataset.command = over ? 'new' : 'resume';
    $('ticket-primary').href = over ? '?view=play' : urlFor('play', match);
  }
  uiKey = '';
  if (onTable) { syncScore(); fit(); }
  if (focus) {
    const item = view === 'rules' || view === 'missing' ? $(view).querySelector('h2') :
      view === 'pause' || view === 'result' ? $('ticket-title') : view === 'play' ? $('rink') : $('start');
    item?.focus({ preventScroll: true });
  }
  if (view === 'play' && !document.hidden) raf = requestAnimationFrame(frame);
}

function syncScore() {
  const s = state(), active = view === 'play', mode = s.pee.mode;
  const seconds = mode === 'puck' ? Math.max(1, Math.ceil(s.pee.time)) : 0;
  const key = [view, s.phase, ...s.scores, mode, seconds].join('/');
  if (key === uiKey) return;
  uiKey = key;
  for (const [i, n] of s.scores.entries()) {
    $('score-' + i).textContent = n; $('score-' + i).setAttribute('aria-label', NAMES[i] + ' ' + n);
  }
  $('table').dataset.phase = s.phase; $('table').dataset.guest = mode;
  let note = 'Drag your corgi. Shoot the biscuit into the opposite bed.', call = '';
  let guestIcon = false;
  if (active) {
    if (s.phase === 'goal') {
      call = NAMES[s.scorer] + ' scores!';
      note = s.lastDogGoal ? 'The whole corgi went into the bed!' : 'Next serve goes to ' + NAMES[1 - s.scorer] + '.';
      guestIcon = s.lastDogGoal;
    } else if (s.phase === 'serve') {
      call = 'Face-off'; note = 'Get your corgis in position.';
    } else if (mode === 'puck') {
      call = 'Pee is the puck · ' + seconds + 's'; note = 'The biscuit is stuck to Pee. Score the whole dog!'; guestIcon = true;
    } else if (mode === 'approach') {
      call = 'Here comes Pee!'; note = 'Pee is making a run for the biscuit.'; guestIcon = true;
    } else if (mode === 'exit') {
      call = 'Loose biscuit!'; note = 'The biscuit is back in play.';
    } else {
      note = matchMedia('(pointer:coarse)').matches ? 'Guard your bed. Bank shots off the rails.' : 'Drag to strike, or play with WASD and the arrow keys.';
    }
  } else if (view === 'pause') note = 'Your match link includes this rally.';
  else if (view === 'result') note = s.lastDogGoal ? 'Pee and the biscuit went in for the winning goal.' : 'First to five takes the match.';
  $('instruction').textContent = note;
  if (guestIcon) portrait($('note-picture'), 'pee'); else biscuitIcon($('note-picture'));
  $('rally-call').textContent = call; visible('rally-call', Boolean(call));
}

function event(kind) {
  playSound(kind);
  if (kind === 'goal' || kind === 'win') {
    const s = state();
    $('announce').textContent = NAMES[s.scorer] + (kind === 'win' ? ' wins. ' : ' scores. ') + 'Pepsi ' + s.scores[0] + ', Pepper ' + s.scores[1] + '.';
  } else if (kind === 'steal') $('announce').textContent = 'Pee has the biscuit. The whole dog is the puck for five seconds.';
  else if (kind === 'drop') $('announce').textContent = 'Pee dropped the biscuit.';
  if (['goal', 'win', 'steal', 'drop', 'serve'].includes(kind)) needsSave = true;
}
function frame(now) {
  if (view !== 'play' || document.hidden) return;
  const s = state();
  if (clock !== null) balance += Math.min(.09, (now - clock) / 1000);
  clock = now;
  while (balance >= TICK && s.phase !== 'finished') {
    tick(s, inputs.read(s), event); balance -= TICK;
  }
  if (s.phase === 'finished') { go('result', match, { replace: true }); return; }
  syncScore(); draw();
  if (needsSave || now - savedAt >= 1400) keep();
  raf = requestAnimationFrame(frame);
}

document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  const a = e.target.closest('a[data-route],a[data-command]');
  if (!a) return;
  e.preventDefault(); wake();
  if (a.dataset.command === 'new') { start(); return; }
  if (a.dataset.command === 'resume') { go('play', match); return; }
  if (a === $('rules-link')) { go('rules', match, { origin: match ? view : 'home' }); return; }
  if (a === $('rules-back')) { go(from, match); return; }
  if (a === $('pause')) { go('pause', match); return; }
  const target = parseRoute(a.href);
  if (view === target.view && match?.id === target.match?.id) return;
  go(target.view, target.match, { origin: target.from });
});
function closeCopy() { visible('copy-box', false); copyCaller?.focus(); }
async function copy(button, failed = null) {
  const record = failed ? { id: failed.id, state: unpack(failed.raw) } : match;
  if (!record?.state) return;
  const url = new URL(urlFor(failed ? failed.view : view, record, from), location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    $('toast').textContent = 'Match link copied'; visible('toast', true);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => visible('toast', false), 1800);
  } catch {
    copyCaller = button; visible('copy-box', true); $('copy-value').value = url;
    $('copy-value').focus(); $('copy-value').select();
  }
}
$('copy-match').addEventListener('click', e => copy(e.currentTarget));
$('copy-pending').addEventListener('click', e => copy(e.currentTarget, pendingSave()));
$('copy-done').addEventListener('click', closeCopy);
$('retry').addEventListener('click', () => { retrySaves(); visible('save-issue', Boolean(pendingSave())); });
window.addEventListener('popstate', restore);
window.addEventListener('storage', () => { if (view === 'home') render(false); });
window.addEventListener('blur', () => { inputs.clear(); });
document.addEventListener('visibilitychange', () => {
  if (view !== 'play') return;
  if (document.hidden) { stop(); keep(); }
  else { clock = null; balance = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
});
window.addEventListener('pagehide', () => { if (view === 'play') { stop(); keep(); } });
window.addEventListener('pageshow', e => { if (e.persisted) restore(); });
const observer = new ResizeObserver(fit);
observer.observe($('space'));
window.addEventListener('resize', fit);
restore();
document.fonts?.ready.then(fit);
