let context;
const effectsKey = 'corgi-curling-v1:sound';
const musicKey = 'corgi-curling-v1:music';
const soundtrack = document.getElementById('soundtrack');
let onRink = false;
export let audible = false;
export let musicEnabled = true;

function readPreferences() {
  try {
    const effects = localStorage.getItem(effectsKey);
    const music = localStorage.getItem(musicKey);
    audible = effects === 'on';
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
export function setMusicActive(active) {
  onRink = active;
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
  if (!audible) context?.suspend().catch(() => {});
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
    context ??= new Audio();
    if (context.state === 'suspended') context.resume().catch(() => {});
  } catch { /* The game can always be played silently. */ }
}
export function toggle() {
  audible = !audible;
  try { localStorage.setItem(effectsKey, audible ? 'on' : 'off'); } catch { /* Optional preference. */ }
  if (audible) { wake(); playSound('slide'); }
  else context?.suspend().catch(() => {});
}
function tone(type, frequency, end, start, length, volume) {
  const oscillator = context.createOscillator(), gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(end, start + length);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + .012);
  gain.gain.exponentialRampToValueAtTime(.0001, start + length);
  oscillator.connect(gain); gain.connect(context.destination);
  oscillator.start(start); oscillator.stop(start + length + .012);
}
export function playSound(name) {
  if (!audible || !context || document.hidden) return;
  const t = context.currentTime;
  if (name === 'toot') {
    tone('sawtooth', 147, 76, t, .15, .068);
    tone('triangle', 111, 48, t + .085, .2, .14);
  } else if (name === 'win') {
    [440, 554, 659].forEach((f, i) => tone('sine', f, f, t + i * .11, .22, .12));
  } else if (name === 'slide') {
    tone('sine', 470, 255, t, .14, .075);
  } else {
    tone('triangle', name === 'bonk' ? 178 : 268, 93, t, .095, .12);
  }
}
