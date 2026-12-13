import { makeEffect } from './effects.mjs?v=20';

let context, output, resume, queued;
const effects = new Map();
const effectsKey = 'corgi-curling-v1:sound';
const musicKey = 'corgi-curling-v1:music';
const soundtrack = document.getElementById('soundtrack');
const waltz = soundtrack?.getAttribute('src');
let onRink = false;
export let audible = true;
export let musicEnabled = true;

function readPreferences() {
  try {
    const effects = localStorage.getItem(effectsKey);
    const music = localStorage.getItem(musicKey);
    audible = effects !== 'off';
    // Honor an explicit mute from before music had its own switch.
    musicEnabled = music === null ? effects !== 'off' : music === 'on';
    if (music === null) localStorage.setItem(musicKey, musicEnabled ? 'on' : 'off');
  } catch { /* Audio preferences can also be used just for this visit. */ }
}
readPreferences();

function syncMusic() {
  if (!soundtrack) return;
  if (!onRink || !musicEnabled || document.hidden) {
    if (!soundtrack.paused) soundtrack.pause();
  } else if (soundtrack.paused) {
    soundtrack.play().catch(() => { /* A fresh match link may need a tap before playback. */ });
  }
}
export function setMusicActive(active, theme = 'classic') {
  onRink = active;
  if (active && soundtrack) {
    const track = theme === 'classic' ? waltz : theme === 'huss' ? soundtrack.dataset.huss : soundtrack.dataset.remix;
    // Keep the music in place through practice, scorecards and returns to the rink.
    if (soundtrack.getAttribute('src') !== track) soundtrack.src = track;
  }
  syncMusic();
}
export function toggleMusic() {
  musicEnabled = !musicEnabled;
  try { localStorage.setItem(musicKey, musicEnabled ? 'on' : 'off'); } catch { /* Optional preference. */ }
  syncMusic();
}
export function refreshAudioPreference(key) {
  if (key !== null && key !== musicKey && key !== effectsKey) return false;
  readPreferences();
  syncEffects();
  syncMusic();
  return true;
}

function retryMusic(event) {
  if (onRink && musicEnabled && soundtrack?.paused && !event.target.closest?.('a, #music')) syncMusic();
}
document.addEventListener('pointerup', retryMusic);
document.addEventListener('keydown', retryMusic);
document.addEventListener('visibilitychange', syncMusic);

export function wake() {
  if (!audible) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!context) {
      context = new Audio();
      output = context.createGain();
      output.connect(context.destination);
      syncEffects();
    }
    if (context.state !== 'running' && !resume) {
      resume = context.resume().then(() => {
        const next = queued;
        queued = null;
        if (next && performance.now() < next.expires) playSound(next.name);
      }).catch(() => { queued = null; }).finally(() => { resume = null; });
    }
  } catch { /* The game can always be played silently. */ }
}
export function toggle() {
  audible = !audible;
  try { localStorage.setItem(effectsKey, audible ? 'on' : 'off'); } catch { /* Optional preference. */ }
  syncEffects();
  if (audible) { wake(); playSound('flick'); }
}
function syncEffects() {
  if (!audible) queued = null;
  if (output) output.gain.value = audible && !document.hidden ? .9 : 0;
}
document.addEventListener('visibilitychange', syncEffects);

export function playSound(name) {
  if (!audible || !output || document.hidden) return;
  if (context.state !== 'running') {
    if (resume && (name === 'flick' || name === 'dribble' || name === 'toot')) queued = { name, expires: performance.now() + 175 };
    return;
  }
  if (name === 'slide') name = 'flick';
  if (name === 'bonk') name = 'wall';
  if (!effects.has(name)) effects.set(name, makeEffect(context, name));
  const buffer = effects.get(name);
  if (!buffer) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  if (name !== 'win') source.playbackRate.value = .94 + Math.random() * .12;
  source.connect(output);
  source.start();
}
