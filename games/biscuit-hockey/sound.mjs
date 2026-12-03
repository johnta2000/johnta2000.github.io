let audio;
const preference = 'biscuit-hockey:sound';
export let audible = false;
try { audible = localStorage.getItem(preference) === 'on'; } catch { /* Optional preference. */ }

export function wake() {
  if (!audible) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { /* An unavailable speaker does not interrupt a rally. */ }
}
export function toggleSound() {
  audible = !audible;
  try { localStorage.setItem(preference, audible ? 'on' : 'off'); } catch { /* Keep it for this visit. */ }
  if (audible) { wake(); playSound('hit'); } else audio?.suspend().catch(() => {});
}
let lastClack = -1;
function tone(start, end, when, length, volume, type = 'sine') {
  const note = audio.createOscillator(), gain = audio.createGain();
  note.type = type;
  note.frequency.setValueAtTime(start, when);
  note.frequency.exponentialRampToValueAtTime(end, when + length);
  gain.gain.setValueAtTime(.0001, when);
  gain.gain.exponentialRampToValueAtTime(volume, when + .004);
  gain.gain.exponentialRampToValueAtTime(.0001, when + length);
  note.connect(gain); gain.connect(audio.destination);
  note.start(when); note.stop(when + length + .01);
}
export function playSound(kind) {
  if (!audible || !audio || document.hidden) return;
  const t = audio.currentTime;
  if (kind === 'hit' || kind === 'rail') {
    if (t - lastClack < .045) return;
    lastClack = t;
    tone(kind === 'hit' ? 630 : 380, 135, t, .068, .12, 'triangle');
  } else if (kind === 'steal') {
    tone(290, 610, t, .10, .085); tone(600, 430, t + .11, .12, .09);
  } else if (kind === 'goal' || kind === 'win') {
    (kind === 'win' ? [392, 494, 587, 784] : [392, 587]).forEach((f, i) => tone(f, f, t + .09 * i, .19, .095));
  }
}
