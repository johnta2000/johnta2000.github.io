import { CLASSIC_LINEUP, ROUNDS, TILE_DRAG, dragAt, stageById, stageFor, validLineup } from './stages.mjs?v=7';

export const WIDTH = 800;
export const HEIGHT = 420;
export const TILE = 68;
export const RADIUS = 21;
export const STEP = 1 / 120;
const LANDING_STEPS = Math.round(1 / STEP);
export const NAMES = ['Pepsi', 'Pepper', 'Pee', 'Poop'];
export const COATS = NAMES.map(name => name.toLowerCase());
export const LOCAL_MODES = ['duo', 'trio', 'quartet'];
export const playerCount = mode => 2 + Math.max(0, LOCAL_MODES.indexOf(mode));
export const validMode = mode => mode === 'solo' || LOCAL_MODES.includes(mode);
export const pieceRadius = mode => ({ trio: 18, quartet: 17 })[mode] ?? RADIUS;
export const FLICKS_PER_PLAYER = 5;
export const COURSES = CLASSIC_LINEUP.map(stageById);
const SAVE_VERSION = 4;
const BUMPER_AIM_OFFSETS = Array.from({ length: 15 }, (_, index) => (index - 7) * .12);
const launchSpots = [210, 152, 268, 94, 326].map(y => ({ x: 79, y }));
// A resting dog can block at most one of these widely spaced spare spots.
// Even a full board has a clear spot when the scoreboard redraws the rink.
for (const x of [25, 117, 209]) {
  for (const y of [210, 118, 302, 26, 394]) launchSpots.push({ x, y });
}
// These spare positions are far enough apart that each resting dog can
// block only one. They stay to the left of the first obstacle on every rink.
const partySpots = [22, 101, 180, 259].flatMap(x => [22, 101, 180, 259, 338].map(y => ({ x, y })));
export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const range = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

export function newMatch(id, mode, stages = CLASSIC_LINEUP, practice = false, difficulty = 'normal') {
  if (!['normal', 'hard'].includes(difficulty)) throw new RangeError('Choose Normal or Hard.');
  if (!validMode(mode)) throw new RangeError('Choose a local or solo match.');
  if (!validLineup(stages)) throw new RangeError('Choose one known stage per round.');
  return { version: SAVE_VERSION, id, mode, stages: [...stages], round: 0, phase: 'aim', dogs: [], ends: [],
    toots: Array(playerCount(mode)).fill(true), ...(practice ? { practice: true } : {}), difficulty };
}

export function beginMatch(game) {
  if (!game.practice) return false;
  delete game.practice;
  delete game.landingSteps;
  delete game.aim;
  game.phase = 'aim';
  game.dogs = [];
  game.toots.fill(true);
  return true;
}

export function flicksInRound(game) {
  return playerCount(game.mode) * (game.practice ? 1 : game.version === 1 ? 2 : FLICKS_PER_PLAYER);
}

const sideAt = (game, shot) => (game.round + shot) % playerCount(game.mode);
export function turn(game) {
  if (game.phase === 'sliding') return game.dogs.at(-1).team;
  return sideAt(game, game.dogs.length);
}

export function launchSpot(game) {
  const gap = 2 * pieceRadius(game.mode) + 2;
  const isClear = spot => game.dogs.every(dog => Math.hypot(dog.x - spot.x, dog.y - spot.y) > gap);
  return launchSpots.find(isClear) ?? partySpots.find(isClear);
}

export function defaultAim(game) {
  const spot = launchSpot(game);
  const target = stageFor(game).target;
  const angle = Math.atan2(target.y - spot.y, target.x - spot.x);
  return { angle, power: game.practice ? .70 : .61 };
}

export function throwDog(game, angle, power) {
  if (game.phase !== 'aim' || game.dogs.length >= flicksInRound(game) || !Number.isFinite(angle) || !Number.isFinite(power)) return false;
  const team = turn(game);
  const speed = 100 + clamp(power, 0, 1) * 470;
  angle = clamp(angle, -1.38, 1.38);
  game.dogs.push({ ...launchSpot(game), team, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  delete game.aim;
  game.phase = 'sliding';
  return true;
}

export function canToot(game) {
  if (game.phase !== 'sliding') return false;
  const dog = game.dogs.at(-1);
  return game.toots[dog.team] && Math.hypot(dog.vx, dog.vy) >= 6;
}

export function emergencyToot(game) {
  if (!canToot(game)) return false;
  const dog = game.dogs.at(-1);
  const target = stageFor(game).target;
  const dx = target.x - dog.x;
  const dy = target.y - dog.y;
  const distance = Math.hypot(dx, dy);
  const kick = clamp(Math.sqrt(2 * TILE_DRAG * distance) * 0.61, 45, 220);
  dog.vx = dog.vx * 0.54 + dx / Math.max(1, distance) * kick;
  dog.vy = dog.vy * 0.54 + dy / Math.max(1, distance) * kick;
  game.toots[dog.team] = false;
  return true;
}

function rebound(dog, leg, springy, radius) {
  const dx = dog.x - leg.x, dy = dog.y - leg.y;
  const distance = Math.hypot(dx, dy);
  const reach = radius + leg.r;
  if (distance >= reach) return false;
  const nx = distance ? dx / distance : -1, ny = distance ? dy / distance : 0;
  dog.x = leg.x + nx * reach;
  dog.y = leg.y + ny * reach;
  const approach = dog.vx * nx + dog.vy * ny;
  if (approach >= 0) return false;
  const away = springy && approach < -45 ? Math.min(500, -approach * 1.12 + 35) : -approach * .84;
  dog.vx += (away - approach) * nx;
  dog.vy += (away - approach) * ny;
  return approach < -30;
}

function bump(a, b, diameter) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const squaredDistance = dx * dx + dy * dy;
  if (squaredDistance >= diameter ** 2) return false;
  const distance = Math.sqrt(squaredDistance);
  const nx = distance ? dx / distance : 1, ny = distance ? dy / distance : 0;
  const split = (diameter - distance) / 2;
  a.x -= nx * split; a.y -= ny * split;
  b.x += nx * split; b.y += ny * split;
  const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (approach <= 0) return false;
  const impulse = approach * 0.92;
  a.vx -= impulse * nx; a.vy -= impulse * ny;
  b.vx += impulse * nx; b.vy += impulse * ny;
  return approach > 30;
}

function nearest(game) {
  const target = stageFor(game).target;
  const distances = Array(playerCount(game.mode)).fill(Infinity);
  for (const dog of game.dogs) {
    distances[dog.team] = Math.min(distances[dog.team], Math.hypot(target.x - dog.x, target.y - dog.y));
  }
  return distances;
}

function finishThrow(game) {
  if (game.dogs.length < flicksInRound(game)) {
    game.phase = 'aim';
    return;
  }
  if (!game.practice) {
    const distances = nearest(game);
    const best = Math.min(...distances);
    const closest = distances.map((d, side) => d - best < .25 ? side : -1).filter(side => side >= 0);
    game.ends.push({ winner: closest.length === 1 ? closest[0] : null, distances });
  }
  game.phase = 'scored';
}

// One fixed physics step. Resting dogs stay in play and can be bumped by later throws.
export function tick(game) {
  if (game.phase !== 'sliding') return '';
  if (game.landingSteps) {
    if (--game.landingSteps === 0) {
      delete game.landingSteps;
      finishThrow(game);
    }
    return '';
  }
  const stage = stageFor(game);
  const radius = pieceRadius(game.mode);
  let sound = '';
  for (const dog of game.dogs) {
    if (!dog.vx && !dog.vy) continue;
    const speed = Math.hypot(dog.vx, dog.vy);
    const next = Math.max(0, speed - dragAt(stage, dog.x, dog.y) * STEP);
    const travel = (speed + next) * STEP / (2 * speed);
    dog.x += dog.vx * travel; dog.y += dog.vy * travel;
    dog.vx *= next / speed; dog.vy *= next / speed;
    for (const [axis, velocity, limit] of [['x', 'vx', WIDTH], ['y', 'vy', HEIGHT]]) {
      if (dog[axis] < radius || dog[axis] > limit - radius) {
        const inside = dog[axis] < radius ? 1 : -1;
        dog[axis] = clamp(dog[axis], radius, limit - radius);
        if (dog[velocity] * inside < 0) {
          if (Math.abs(dog[velocity]) > 30) sound = 'wall';
          dog[velocity] *= -0.76;
        }
      }
    }
    for (const leg of stage.legs) {
      if (rebound(dog, leg, stage.theme === 'bumper', radius)) sound = stage.theme === 'bumper' ? 'bumper' : 'post';
    }
  }
  for (let i = 0; i < game.dogs.length; i++) {
    for (let j = i + 1; j < game.dogs.length; j++) if (bump(game.dogs[i], game.dogs[j], radius * 2)) sound = 'bump';
  }
  if (game.dogs.every(dog => !dog.vx && !dog.vy)) game.landingSteps = LANDING_STEPS;
  return sound;
}

export function nextRound(game) {
  if (game.practice || game.phase !== 'scored' || game.round === ROUNDS - 1) return false;
  if (game.version === 1) game.version = 2;
  game.round++;
  game.dogs = [];
  game.phase = 'aim';
  return true;
}

export function totals(game, count = game.ends.length) {
  const points = Array(playerCount(game.mode)).fill(0);
  for (const end of game.ends.slice(0, count)) if (end.winner !== null) points[end.winner]++;
  return points;
}

// Pepper tries several real throws, including ricochets. A little imprecision leaves room to beat him.
export function pepperAim(game, random = Math.random) {
  const direct = defaultAim(game).angle;
  const bumpers = stageFor(game).theme === 'bumper';
  const offsets = bumpers ? BUMPER_AIM_OFFSETS : [0, -.12, .12, -.26, .26, -.55, .55, -.79, .79];
  const powers = bumpers ? [.64, .76, .86, .93, 1] : [.52, .65, .72, .79, .88, .98];
  let best = { angle: direct, power: 0.7, value: Infinity };
  for (const offset of offsets) {
    for (const power of powers) {
      const sim = { ...game, dogs: game.dogs.map(dog => ({ ...dog })), ends: [...game.ends] };
      throwDog(sim, direct + offset, power);
      for (let i = 0; sim.phase === 'sliding' && i < 1000; i++) tick(sim);
      const [other, pepper] = nearest(sim);
      const value = pepper - Math.min(90, other) * 0.22;
      if (value < best.value) best = { angle: direct + offset, power, value };
    }
  }
  return { angle: best.angle + (random() - 0.5) * 0.16, power: clamp(best.power + (random() - 0.5) * 0.13, 0, 1) };
}

export function validMatch(game) {
  if (!game || ![1, 2, 3, SAVE_VERSION].includes(game.version) || typeof game.id !== 'string' || !/^[a-z0-9-]{8,64}$/i.test(game.id) ||
      !validMode(game.mode) || !Number.isInteger(game.round) || !range(game.round, 0, ROUNDS - 1) ||
      !['aim', 'sliding', 'scored'].includes(game.phase) || !Array.isArray(game.toots) ||
      !game.toots.every(v => typeof v === 'boolean') ||
      !Array.isArray(game.ends) || !Array.isArray(game.dogs)) return false;
  const players = playerCount(game.mode);
  if (game.landingSteps !== undefined && (game.phase !== 'sliding' ||
      !Number.isInteger(game.landingSteps) || !range(game.landingSteps, 1, LANDING_STEPS) ||
      !game.dogs.every(dog => dog && dog.vx === 0 && dog.vy === 0))) return false;
  if (game.difficulty !== undefined && !['normal', 'hard'].includes(game.difficulty)) return false;
  if (game.toots.length !== players || (game.version < 4 && players !== 2)) return false;
  if (game.version >= 3 ? !validLineup(game.stages) : game.stages !== undefined) return false;
  if (game.practice !== undefined && (game.version < 4 || game.practice !== true || game.round !== 0)) return false;
  const limit = flicksInRound(game);
  const scored = game.phase === 'scored';
  if (game.aim != null && (game.phase !== 'aim' || !range(game.aim.angle, -1.38, 1.38) || !range(game.aim.power, 0, 1))) return false;
  if (game.dogs.length > limit || game.ends.length !== game.round + Number(scored && !game.practice) ||
      (scored && game.dogs.length !== limit) || (game.phase === 'aim' && game.dogs.length === limit) ||
      (game.phase === 'sliding' && !game.dogs.length)) return false;
  return game.ends.every(end => end && (end.winner === null || Number.isInteger(end.winner) && range(end.winner, 0, players - 1)) &&
    Array.isArray(end.distances) && end.distances.length === players && end.distances.every(n => range(n, 0, 1000))) &&
    game.dogs.every((dog, i) => dog && dog.team === sideAt(game, i) &&
      range(dog.x, 0, WIDTH) && range(dog.y, 0, HEIGHT) && range(dog.vx, -1400, 1400) && range(dog.vy, -1400, 1400));
}

export function restoreMatch(game) {
  if (!validMatch(game)) return null;
  // An unfinished round gains the extra flicks. A recorded four-flick result
  // keeps its original board and score, including after import or a refresh.
  return game.version === 1 && game.phase !== 'scored' ? { ...game, version: 2 } : game;
}
