import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, RADIUS, WIDTH, emergencyToot, newMatch, nextRound, pepperAim, throwDog, tick, totals, turn, validMatch } from '../../games/corgi-curling/engine.mjs';
const fresh = () => newMatch('test-match-01', 'duo');
function settle(g) {
  for (let i = 0; i < 1100 && g.phase === 'sliding'; i++) tick(g);
  assert.notEqual(g.phase, 'sliding');
  assert.ok(validMatch(g));
}
test('three rounds alternate the opener and award the nearest side exactly once', () => {
  const g = fresh();
  for (let round = 0; round < 3; round++) {
    for (let shot = 0; shot < 4; shot++) {
      assert.equal(turn(g), (round + shot) % 2);
      const side = turn(g);
      assert.ok(throwDog(g, side ? .54 : -.02, side ? .45 : .69));
      assert.equal(throwDog(g, 0, .4), false);
      settle(g);
    }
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
  for (let i = 0; i < 2; i++) { throwDog(g, 0, .75); assert.equal(emergencyToot(g), false); settle(g); }
  nextRound(g); assert.deepEqual(g.toots, [false, false]);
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
