export const WIDTH = 1000;
export const HEIGHT = 500;
export const WALL = { left: 42, right: 958, top: 26, bottom: 474 };
export const GOAL = { top: 156, bottom: 344 };
export const STRIKER = 40;
export const BISCUIT = 21;
export const GUEST = 33;
export const WIN = 5;
export const TICK = 1 / 120;
export const NAMES = ['Pepsi', 'Pepper'];
const MAX_PUCK_SPEED = 1130;
const MAX_STRIKER_SPEED = 1720;
const STEP_IN = .82;
const STEP_OUT = .72;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const ease = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

function newStriker(i) {
  return { x: i === 0 ? 175 : 825, y: HEIGHT / 2, vx: 0, vy: 0 };
}

export function newMatch() {
  return {
    phase: 'serve', time: .75, scores: [0, 0], scorer: null, lastDogGoal: false,
    paddles: [newStriker(0), newStriker(1)],
    puck: { x: WIDTH / 2, y: HEIGHT / 2, vx: 0, vy: 0, angle: 0 },
    pee: { mode: 'away', time: 6, x: 500, y: -65, fromX: 500, fromY: -65, visits: 0 },
    quiet: 0,
  };
}

export function strikerTarget(side, x, y) {
  const lo = side === 0 ? WALL.left + STRIKER : WIDTH / 2 + STRIKER;
  const hi = side === 0 ? WIDTH / 2 - STRIKER : WALL.right - STRIKER;
  return { x: clamp(x, lo, hi), y: clamp(y, WALL.top + STRIKER, WALL.bottom - STRIKER) };
}

function moveStriker(pad, side, target) {
  pad.vx = 0;
  pad.vy = 0;
  if (!target) return;
  const end = strikerTarget(side, target.x, target.y);
  const dx = end.x - pad.x, dy = end.y - pad.y;
  const distance = Math.hypot(dx, dy);
  if (distance < .001) return;
  const speed = Math.min(MAX_STRIKER_SPEED, distance / TICK);
  pad.vx = dx * speed / distance;
  pad.vy = dy * speed / distance;
  pad.x += pad.vx * TICK;
  pad.y += pad.vy * TICK;
}

function limitSpeed(puck) {
  const speed = Math.hypot(puck.vx, puck.vy);
  if (speed > MAX_PUCK_SPEED) {
    puck.vx *= MAX_PUCK_SPEED / speed;
    puck.vy *= MAX_PUCK_SPEED / speed;
  }
}

// Resolve using the moving striker's normal velocity: blocking a shot and
// swiping through the same biscuit produce different rebounds.
function strike(puck, pad, side, radius, say) {
  const dx = puck.x - pad.x, dy = puck.y - pad.y;
  const gap = Math.hypot(dx, dy), reach = STRIKER + radius;
  if (gap >= reach) return;
  const nx = gap > .0001 ? dx / gap : side === 0 ? 1 : -1;
  const ny = gap > .0001 ? dy / gap : 0;
  puck.x = pad.x + nx * (reach + .03);
  puck.y = pad.y + ny * (reach + .03);
  const closing = (puck.vx - pad.vx) * nx + (puck.vy - pad.vy) * ny;
  if (closing >= 0) return;
  const impulse = -1.87 * closing;
  puck.vx += impulse * nx;
  puck.vy += impulse * ny;
  limitSpeed(puck);
  if (impulse > 85) say('hit');
}

// A mouth has two round posts. A grazing biscuit can bank off a post
// without scoring until the entire biscuit has crossed the goal line.
function post(puck, x, y, radius, towardRink) {
  const dx = puck.x - x, dy = puck.y - y;
  const gap = Math.hypot(dx, dy), reach = radius + 3;
  if (gap >= reach) return;
  const nx = gap ? dx / gap : towardRink, ny = gap ? dy / gap : 0;
  puck.x = x + nx * (reach + .03);
  puck.y = y + ny * (reach + .03);
  const into = puck.vx * nx + puck.vy * ny;
  if (into < 0) {
    puck.vx -= 1.91 * into * nx;
    puck.vy -= 1.91 * into * ny;
  }
}

function boards(p, radius, say) {
  const ix = p.vx, iy = p.vy;
  if (p.y < WALL.top + radius) { p.y = WALL.top + radius; p.vy = Math.abs(p.vy) * .94; }
  if (p.y > WALL.bottom - radius) { p.y = WALL.bottom - radius; p.vy = -Math.abs(p.vy) * .94; }
  if (p.y <= GOAL.top || p.y >= GOAL.bottom) {
    if (p.x < WALL.left + radius) { p.x = WALL.left + radius; p.vx = Math.abs(p.vx) * .94; }
    if (p.x > WALL.right - radius) { p.x = WALL.right - radius; p.vx = -Math.abs(p.vx) * .94; }
  }
  for (const edge of [WALL.left, WALL.right]) {
    if (Math.abs(p.x - edge) > radius + 3) continue;
    const inward = edge === WALL.left ? 1 : -1;
    post(p, edge, GOAL.top, radius, inward);
    post(p, edge, GOAL.bottom, radius, inward);
  }
  if (Math.hypot(ix - p.vx, iy - p.vy) > 135) say('rail');
}

function visit(s, say) {
  const dog = s.pee, puck = s.puck;
  dog.time -= TICK;
  switch (dog.mode) {
    case 'away':
      if (dog.time > 0) return;
      dog.mode = 'approach';
      dog.time = STEP_IN;
      dog.visits++;
      dog.x = dog.fromX = clamp(puck.x + (dog.visits % 2 ? 100 : -100), 175, 825);
      dog.y = dog.fromY = dog.visits % 2 ? -64 : HEIGHT + 64;
      say('arrive');
      return;
    case 'approach': {
      const t = ease(clamp(1 - dog.time / STEP_IN, 0, 1));
      dog.x = lerp(dog.fromX, puck.x, t);
      dog.y = lerp(dog.fromY, puck.y, t);
      if (Math.hypot(dog.x - puck.x, dog.y - puck.y) > GUEST + BISCUIT - 8) return;
      dog.mode = 'puck';
      dog.time = 5;
      dog.x = puck.x; dog.y = puck.y;
      say('steal');
      return;
    }
    case 'puck':
      dog.x = puck.x; dog.y = puck.y;
      if (dog.time > 0) return;
      dog.mode = 'exit'; dog.time = STEP_OUT;
      dog.fromX = dog.x; dog.fromY = dog.y;
      say('drop');
      return;
    case 'exit': {
      const t = ease(clamp(1 - dog.time / STEP_OUT, 0, 1));
      dog.x = lerp(dog.fromX, clamp(dog.fromX + 110, 90, 910), t);
      dog.y = lerp(dog.fromY, dog.fromY < HEIGHT / 2 ? -70 : HEIGHT + 70, t);
      if (dog.time <= 0) { dog.mode = 'away'; dog.time = 12 + dog.visits % 5; }
    }
  }
}

function goal(s, who, say) {
  s.scores[who]++;
  s.scorer = who;
  s.lastDogGoal = s.pee.mode === 'puck';
  s.phase = s.scores[who] === WIN ? 'finished' : 'goal';
  s.time = s.phase === 'finished' ? 0 : 1.25;
  s.puck.vx = 0; s.puck.vy = 0;
  say(s.phase === 'finished' ? 'win' : 'goal');
}

function faceOff(s) {
  s.phase = 'serve'; s.time = .7; s.quiet = 0;
  Object.assign(s.puck, { x: WIDTH / 2, y: HEIGHT / 2, vx: 0, vy: 0, angle: 0 });
  if (s.pee.mode !== 'away') {
    s.pee.time = s.pee.mode === 'approach' ? 1.4 : 11;
    s.pee.mode = 'away';
  }
  if (s.pee.visits === 0 && s.scores[0] + s.scores[1] >= 2) s.pee.time = Math.min(s.pee.time, 1);
}

const silent = () => {};
export function tick(s, targets, say = silent) {
  if (s.phase === 'finished') return;
  s.paddles.forEach((p, i) => moveStriker(p, i, targets[i]));
  if (s.phase === 'goal') {
    s.time -= TICK;
    if (s.time <= 0) faceOff(s);
    return;
  }
  if (s.phase === 'serve') {
    s.time -= TICK;
    if (s.time <= 0) {
      s.phase = 'live'; s.time = 0;
      s.puck.vx = s.scorer === null ? 0 : s.scorer === 0 ? 182 : -182;
      s.puck.vy = (s.scores[0] + s.scores[1]) % 2 ? -67 : 67;
      say('serve');
    }
    return;
  }
  const p = s.puck;
  const radius = s.pee.mode === 'puck' ? GUEST : BISCUIT;
  p.x += p.vx * TICK; p.y += p.vy * TICK;
  p.angle = (p.angle + (p.vx + p.vy * .4) * TICK / (radius * 1.9)) % (Math.PI * 2);
  const friction = 1 - TICK * .105;
  p.vx *= friction; p.vy *= friction;
  s.paddles.forEach((pad, i) => strike(p, pad, i, radius, say));
  boards(p, radius, say);
  if (p.x + radius <= WALL.left) { goal(s, 1, say); return; }
  if (p.x - radius >= WALL.right) { goal(s, 0, say); return; }
  if (Math.hypot(p.vx, p.vy) < 55) {
    s.quiet += TICK;
    if (s.quiet >= 1.4) {
      const angle = Math.atan2(HEIGHT / 2 - p.y, WIDTH / 2 - p.x);
      p.vx = Math.cos(angle) * 145; p.vy = Math.sin(angle) * 145; s.quiet = 0;
    }
  } else s.quiet = 0;
  visit(s, say);
}
