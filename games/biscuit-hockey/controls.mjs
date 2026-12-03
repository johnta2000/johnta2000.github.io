import { HEIGHT, STRIKER, TICK, WIDTH } from './hockey.mjs';

const controls = [
  ['KeyA', 'KeyD', 'KeyW', 'KeyS'],
  ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
];
const movementKeys = new Set(controls.flat());

export function createControls(canvas, table, game) {
  const fingers = [null, null], targets = [null, null], keys = new Set();
  const pointers = new Map();
  function onTable(e) {
    const box = table.getBoundingClientRect();
    const u = (e.clientX - box.left) / box.width, v = (e.clientY - box.top) / box.height;
    return table.classList.contains('portrait')
      ? { x: v * WIDTH, y: (1 - u) * HEIGHT }
      : { x: u * WIDTH, y: v * HEIGHT };
  }
  function aim(finger, point) {
    targets[finger.side] = { x: point.x + finger.dx, y: point.y + finger.dy };
  }
  function release(id, cancelled) {
    const finger = pointers.get(id);
    if (!finger) return;
    pointers.delete(id);
    fingers[finger.side] = null;
    if (cancelled) targets[finger.side] = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !game.begin()) return;
    const point = onTable(e);
    const side = point.x < WIDTH / 2 ? 0 : 1;
    if (fingers[side] !== null) return;
    const pad = game.state().paddles[side];
    const grabbed = Math.hypot(point.x - pad.x, point.y - pad.y) <= STRIKER + 12;
    const finger = { side, dx: grabbed ? pad.x - point.x : 0, dy: grabbed ? pad.y - point.y : 0 };
    fingers[side] = e.pointerId;
    pointers.set(e.pointerId, finger);
    aim(finger, point);
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    const finger = pointers.get(e.pointerId);
    if (finger) { aim(finger, onTable(e)); e.preventDefault(); }
  });
  canvas.addEventListener('pointerup', e => {
    const finger = pointers.get(e.pointerId);
    if (finger) aim(finger, onTable(e));
    // The last sample can arrive between physics frames during a quick swipe.
    release(e.pointerId, false);
  });
  canvas.addEventListener('pointercancel', e => release(e.pointerId, true));
  canvas.addEventListener('lostpointercapture', e => release(e.pointerId, true));
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.altKey || e.ctrlKey || e.target.closest?.('input,textarea')) return;
    if (e.code === 'Escape' && !e.repeat && game.escape()) { e.preventDefault(); return; }
    if (e.target === canvas && ['Enter','Space'].includes(e.code) && !game.playing()) {
      if (game.begin()) e.preventDefault();
      return;
    }
    if (game.playing() && movementKeys.has(e.code)) { e.preventDefault(); keys.add(e.code); }
  });
  document.addEventListener('keyup', e => keys.delete(e.code));
  function clear() {
    for (const id of [...pointers.keys()]) release(id, true);
    targets.fill(null); keys.clear();
  }
  function read(s) {
    const vertical = table.classList.contains('portrait');
    return controls.map(([left, right, up, down], i) => {
      if (fingers[i] !== null) return targets[i];
      const dx = Number(keys.has(right)) - Number(keys.has(left));
      const dy = Number(keys.has(down)) - Number(keys.has(up));
      const distance = Math.hypot(dx, dy), pad = s.paddles[i];
      if (distance) {
        targets[i] = null;
        const speed = 680 * TICK / distance;
        return { x: pad.x + (vertical ? dy : dx) * speed, y: pad.y + (vertical ? -dx : dy) * speed };
      }
      return targets[i];
    });
  }
  return { read, clear, held: i => fingers[i] !== null };
}
