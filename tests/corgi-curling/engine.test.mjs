import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, HEIGHT, RADIUS, WIDTH, emergencyToot, flicksInRound, newMatch, nextRound, pepperAim, restoreMatch, throwDog, tick, totals, turn, validMatch } from '../../games/corgi-curling/engine.mjs';
const fresh = () => newMatch('test-match-01', 'duo');
function settle(g) {
  for (let i = 0; i < 1100 && g.phase === 'sliding'; i++) tick(g);
  assert.notEqual(g.phase, 'sliding');
  assert.ok(validMatch(g));
}
test('three rounds alternate the opener and score once after both sides have flicked five times', () => {
  const g = fresh();
  for (let round = 0; round < 3; round++) {
    assert.equal(flicksInRound(g), 10);
    for (let shot = 0; shot < 10; shot++) {
      assert.equal(turn(g), (round + shot) % 2);
      const side = turn(g);
      assert.ok(throwDog(g, side ? .54 : -.02, side ? .45 : .69));
      assert.equal(throwDog(g, 0, .4), false);
      settle(g);
      assert.equal(g.phase, shot === 9 ? 'scored' : 'aim');
      assert.equal(g.ends.length, round + Number(shot === 9));
    }
    assert.deepEqual([0, 1].map(side => g.dogs.filter(d => d.team === side).length), [5, 5]);
    assert.equal(throwDog(g, 0, .8), false);
    tick(g);
    assert.equal(g.ends.length, round + 1);
    assert.deepEqual(restoreMatch(JSON.parse(JSON.stringify(g))).ends, g.ends);
    const target = COURSES[round].target;
    const best = [0,1].map(team => Math.min(...g.dogs.filter(d => d.team === team).map(d => Math.hypot(d.x - target.x, d.y - target.y))));
    assert.deepEqual(best, g.ends[round].distances);
    assert.equal(g.ends[round].winner, best[0] < best[1] ? 0 : 1);
    assert.equal(nextRound(g), round < 2);
  }
  assert.equal(totals(g).reduce((a,b) => a+b, 0), 3);
});
test('one mid-slide toot per side survives rounds and serialization', () => {
  const g = fresh();
  assert.equal(emergencyToot(g), false);
  throwDog(g, .32, .73);
  for (let i = 0; i < 75; i++) tick(g);
  const before = { ...g.dogs[0] };
  assert.ok(emergencyToot(g));
  assert.notEqual(g.dogs[0].vy, before.vy);
  assert.equal(emergencyToot(g), false);
  const restored = JSON.parse(JSON.stringify(g));
  settle(g); settle(restored); assert.deepEqual(g, restored);
  throwDog(g, -.25, .5); assert.ok(emergencyToot(g)); settle(g);
  while (g.dogs.length < 10) { assert.ok(throwDog(g, 0, .75)); assert.equal(emergencyToot(g), false); settle(g); }
  assert.ok(nextRound(g)); assert.deepEqual(g.toots, [false, false]);
});
test('the tenth corgi has a clear starting spot even when the normal lanes are full', () => {
  const g = fresh();
  const parked = [[79, 210], [79, 152], [79, 268], [79, 94], [79, 326], [25, 210], [25, 118], [25, 302], [25, 26]];
  g.dogs = parked.map(([x, y], index) => ({ x, y, team: index % 2, vx: 0, vy: 0 }));
  assert.ok(throwDog(g, .1, .7));
  const spot = g.dogs.at(-1);
  assert.ok(spot.x >= RADIUS && spot.x <= WIDTH - RADIUS && spot.y >= RADIUS && spot.y <= HEIGHT - RADIUS);
  assert.ok(parked.every(([x, y]) => Math.hypot(x - spot.x, y - spot.y) > 2 * RADIUS));
  assert.ok(COURSES[0].legs.every(leg => Math.hypot(leg.x - spot.x, leg.y - spot.y) > RADIUS + leg.r));
  settle(g);
  assert.equal(g.phase, 'scored');
});
test('old unfinished rounds gain six flicks, while previously scored rounds keep their result', () => {
  const old = { ...fresh(), version: 1 };
  for (let shot = 0; shot < 3; shot++) {
    assert.ok(throwDog(old, .1, .65));
    if (!shot) assert.ok(emergencyToot(old));
    settle(old);
  }
  old.aim = { angle: -.2, power: .73 };
  assert.deepEqual(restoreMatch(structuredClone(old)), { ...old, version: 2 });
  assert.ok(throwDog(old, old.aim.angle, old.aim.power));
  tick(old);
  const resumed = restoreMatch(structuredClone(old));
  assert.deepEqual(resumed, { ...old, version: 2 });
  settle(resumed);
  assert.equal(resumed.phase, 'aim'); assert.equal(resumed.ends.length, 0);
  for (let i = 4; i < 10; i++) { assert.ok(throwDog(resumed, 0, .7)); settle(resumed); }
  assert.equal(resumed.phase, 'scored'); assert.equal(resumed.ends.length, 1);

  settle(old);
  const scored = restoreMatch(structuredClone(old));
  assert.deepEqual(scored, old);
  assert.equal(flicksInRound(scored), 4);
  assert.equal(restoreMatch({ ...old, version: 2 }), null);
  assert.ok(nextRound(scored));
  assert.equal(flicksInRound(scored), 10); assert.deepEqual(scored.ends, old.ends); assert.deepEqual(scored.toots, old.toots);
  assert.equal(restoreMatch({ ...resumed, phase: 'aim', ends: [] }), null);
});
test('legs, rails, and stationary corgis change a slide on impact', () => {
  const g = fresh(); throwDog(g, 0, .72);
  const dog = g.dogs[0], leg = COURSES[0].legs[0];
  Object.assign(dog, { x: leg.x - leg.r - RADIUS - .2, y: leg.y, vx: 170, vy: 0 });
  assert.equal(tick(g), 'bonk'); assert.ok(dog.vx < 0);
  Object.assign(dog, { x: WIDTH - RADIUS - .2, y: 175, vx: 160, vy: 0 });
  assert.equal(tick(g), 'bonk'); assert.ok(dog.vx < 0);
  Object.assign(dog, { x: 200, y: 200, vx: 0, vy: 0 });
  g.dogs.push({ x: 200 - RADIUS*2 - .1, y: 200, vx: 100, vy: 0, team: 1 });
  assert.equal(tick(g), 'bump'); assert.ok(dog.vx > 75);
});
test('Pepper can choose a reachable shot without changing the real board', () => {
  const g = fresh(); throwDog(g, .35, .5); settle(g);
  const saved = structuredClone(g);
  const aim = pepperAim(g, () => .5);
  assert.deepEqual(g, saved);
  throwDog(g, aim.angle, aim.power); settle(g);
  assert.ok(Math.hypot(g.dogs[1].x - COURSES[0].target.x, g.dogs[1].y - COURSES[0].target.y) < 50);
});
test('invalid backups and impossible turns cannot enter a match', () => {
  const g = fresh();
  assert.ok(validMatch(g)); assert.equal(validMatch({ ...g, phase: 'sliding' }), false);
  assert.equal(validMatch({ ...g, aim: { angle: 0, power: 900 } }), false);
  assert.equal(validMatch({ ...g, ends: [{ winner: null, distances: [4,4] }] }), false);
  assert.equal(validMatch({ ...g, toots: [true, 'yes'] }), false);
});
