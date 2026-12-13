import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COURSES, HEIGHT, RADIUS, WIDTH, beginMatch, completedRounds, defaultAim, emergencyToot, flicksInHeat,
  flicksInRound, heatIndex, heatScore, launchSpot, newMatch, nextRound, pepperAim, restoreMatch,
  roundResults, scoringDistances, throwDog, tick, totals, turn, validMatch,
} from '../../games/corgi-curling/engine.mjs';
import { CLASSIC_LINEUP, HOUSE_MIX, STAGES, dragAt, shuffledLineup, stageFor, validLineup } from '../../games/corgi-curling/stages.mjs';
const fresh = () => newMatch('test-match-01', 'duo');
test('outfits persist without changing throws or scores, and older games remain playable', () => {
  const baseline = fresh();
  delete baseline.theme;
  assert.ok(restoreMatch(baseline));
  assert.equal(restoreMatch({ ...baseline, theme: 'unknown' }), null);
  assert.throws(() => newMatch(baseline.id, 'duo', undefined, false, 'normal', 'closest', 'unknown'), RangeError);
  const games = ['classic', 'isoxo', 'isoknock', 'b2b', 'huss'].map(theme =>
    newMatch(baseline.id, 'duo', CLASSIC_LINEUP, true, 'normal', 'closest', theme));
  for (const game of games) {
    assert.ok(beginMatch(game));
    for (let i = 0; i < 10; i++) {
      throwDog(game, (i % 3 - 1) * .08, .68);
      if (!i) emergencyToot(game);
      settle(game);
    }
    assert.deepEqual(game.dogs, games[0].dogs);
    assert.deepEqual(game.ends, games[0].ends);
    assert.equal(restoreMatch(structuredClone(game)).theme, game.theme);
  }
});
test('Best Average measures individual final distances, accounts for bumps and resets each heat', () => {
  const g = newMatch('average-test', 'quartet', HOUSE_MIX, true, 'hard', 'average');
  assert.ok(beginMatch(g));
  const { x, y } = stageFor(g).target;
  const dog = (team, dx, dy) => ({ team, x: x + dx, y: y + dy, vx: 0, vy: 0 });
  g.dogs.push(dog(0, 0, 0));
  assert.deepEqual(scoringDistances(g), [0, Infinity, Infinity, Infinity]);
  g.dogs.push(dog(1, 0, 60), dog(2, -80, 60), dog(3, -150, 0),
              dog(0, -240, 0), dog(1, 0, -60), dog(2, 80, -60), dog(3, 0, 180));
  g.phase = 'sliding'; g.landingSteps = 1;
  assert.equal(heatScore({ ...g, scoring: 'closest' }).winner, 0);
  assert.deepEqual(heatScore(g), { winner: 1, distances: [120, 60, 100, 165] });
  g.dogs[1].y = y + 140;
  assert.equal(heatScore(g).winner, null);
  g.dogs[1].y = y + 150;
  const resumed = restoreMatch(structuredClone(g));
  tick(resumed);
  assert.deepEqual(resumed.ends, [{ winner: 2, distances: [120, 105, 100, 165] }]);
  assert.deepEqual(totals(resumed), [0, 0, 1, 0]);
  assert.deepEqual(scoringDistances(resumed), Array(4).fill(Infinity));
  assert.equal(restoreMatch(resumed).scoring, 'average');
});
test('new games default to Closest Corgi and old saves always keep the original scoring', () => {
  const g = fresh();
  assert.equal(g.scoring, 'closest');
  assert.throws(() => newMatch(g.id, g.mode, HOUSE_MIX, false, 'normal', 'bad'), RangeError);
  assert.equal(restoreMatch({ ...g, scoring: 'bad' }), null);
  delete g.scoring;
  assert.equal(restoreMatch(g), null);
  g.version = 5;
  assert.equal(restoreMatch({ ...g, scoring: 'average' }), null);
  for (let i = 0; i < 10; i++) { throwDog(g, 0, .4 + i * .05); settle(g); }
  assert.deepEqual(restoreMatch(g).ends[0], heatScore({ ...g, scoring: 'closest' }));
});
test('the last landing holds for one second and a restored hold scores once', () => {
  const game = fresh();
  for (let i = 0; i < flicksInRound(game) - 1; i++) {
    throwDog(game, 0, .5); settle(game);
  }
  throwDog(game, 0, .5);
  while (!game.landingSteps && game.phase === 'sliding') tick(game);
  assert.equal(game.landingSteps, 120);
  const resume = restoreMatch(structuredClone(game));
  for (let i = 0; i < 119; i++) tick(resume);
  assert.equal(resume.ends.length, 0);
  assert.equal(throwDog(resume, 0, 1), false);
  assert.equal(emergencyToot(resume), false);
  tick(resume);
  assert.equal(resume.phase, 'scored'); assert.equal(resume.ends.length, 1);
  tick(resume); assert.equal(resume.ends.length, 1);
});
test('Hard survives practice and restoration, and pre-difficulty saves remain playable', () => {
  const hard = newMatch('difficulty-test', 'quartet', HOUSE_MIX, true, 'hard');
  assert.ok(beginMatch(hard));
  assert.equal(restoreMatch(structuredClone(hard)).difficulty, 'hard');
  const old = fresh();
  delete old.difficulty;
  assert.ok(restoreMatch(old));
  assert.equal(restoreMatch({ ...old, difficulty: 'unknown' }), null);
});
function settle(g) {
  for (let i = 0; i < 1100 && g.phase === 'sliding'; i++) tick(g);
  assert.notEqual(g.phase, 'sliding');
  assert.ok(validMatch(g));
}
test('practice saves without a score and clears the rink and toots before round one', () => {
  for (const [mode, players] of [['solo', 2], ['duo', 2], ['trio', 3], ['quartet', 4]]) {
    const g = newMatch('practice-test', mode, HOUSE_MIX, true);
    for (let side = 0; side < players; side++) {
      assert.equal(turn(g), side);
      assert.ok(throwDog(g, 0, .72));
      assert.ok(emergencyToot(g));
      settle(g);
    }
    assert.equal(g.phase, 'scored');
    assert.deepEqual(g.ends, []);
    assert.equal(nextRound(g), false);
    const restored = restoreMatch(JSON.parse(JSON.stringify(g)));
    assert.ok(beginMatch(restored));
    assert.equal(flicksInRound(restored), players === 4 ? 16 : players * 5);
    assert.deepEqual(restored.dogs, []);
    assert.deepEqual(restored.toots, Array(players).fill(true));
    assert.equal(stageFor(restored).id, HOUSE_MIX[0]);
    assert.equal(turn(restored), 0);
  }
});
test('six heats rotate openers, clear automatically and restore at the last landing without double scoring', () => {
  for (const [mode, players, limits] of [['trio', 3, [9, 6]], ['quartet', 4, [8, 8]]]) {
    let game = newMatch('heat-save', mode, HOUSE_MIX);
    const expected = Array(players).fill(0);
    for (let round = 0; round < 3; round++) {
      for (let heat = 0; heat < 2; heat++) {
        const index = round * 2 + heat;
        assert.equal(stageFor(game).id, HOUSE_MIX[round]);
        assert.equal(game.dogs.length, 0);
        assert.equal(heatIndex(game), heat);
        assert.equal(completedRounds(game), round);
        assert.equal(flicksInHeat(game), limits[heat]);
        for (let i = 0; i < limits[heat]; i++) {
          assert.equal(turn(game), (index + i) % players);
          assert.ok(throwDog(game, (i - 3) * .08, .6));
          if (i < players) {
            const team = game.dogs.at(-1).team;
            // Half the players save their toot for Heat 2, the others try to use it twice.
            if (heat === 1 || team % 2 === 0) assert.equal(emergencyToot(game), team % 2 === heat);
          }
          if (i + 1 < limits[heat]) settle(game);
        }
        while (!game.landingSteps) tick(game);
        const score = heatScore(game);
        if (score.winner !== null) expected[score.winner]++;
        game = restoreMatch(JSON.parse(JSON.stringify(game)));
        assert.equal(game.ends.length, index);
        assert.ok(!throwDog(game, 0, .5));
        settle(game);
        assert.equal(game.ends.length, index + 1);
        assert.deepEqual(game.ends.at(-1), score);
        assert.deepEqual(totals(game), expected);
        assert.deepEqual(game.toots, Array.from({ length: players }, (_, i) => heat === 0 && i % 2 === 1));
        assert.equal(game.phase, heat === 0 ? 'aim' : 'scored');
        assert.equal(game.dogs.length, heat === 0 ? 0 : limits[heat]);
        assert.equal(completedRounds(game), round + heat);
        assert.equal(roundResults(game, round).length, heat + 1);
        if (!heat) assert.equal(nextRound(game), false);
        game = restoreMatch(JSON.parse(JSON.stringify(game)));
        assert.ok(game);
      }
      assert.equal(nextRound(game), round < 2);
    }
    assert.equal(validMatch({ ...game, ends: game.ends.slice(1) }), false);
    assert.equal(validMatch({ ...game, phase: 'aim', dogs: [] }), false);
  }
});
test('a tied heat gives no point and early scorecards exclude later heats', () => {
  const game = newMatch('heat-tie', 'trio');
  const target = stageFor(game).target;
  for (let i = 0; i < 9; i++) {
    throwDog(game, 0, .5);
    if (i < 8) settle(game);
  }
  while (!game.landingSteps) tick(game);
  for (const [i, dog] of game.dogs.entries()) {
    dog.x = target.x - 20 - i * 40; dog.y = target.y;
  }
  game.dogs[1].x = target.x + 20;
  settle(game);
  assert.equal(game.ends[0].winner, null);
  assert.deepEqual(totals(game), [0, 0, 0]);
  game.ends.push({ winner: 1, distances: [20, 10, 40] }, { winner: 2, distances: [10, 20, 5] });
  assert.deepEqual(totals(game, 1), [0, 1, 0]);
  assert.deepEqual(totals(game), [0, 1, 1]);
});
test('existing group matches keep their five-flick boards, turn order and scores', () => {
  for (const [mode, players] of [['trio', 3], ['quartet', 4]]) {
    const g = { ...newMatch('group-test', mode, HOUSE_MIX), version: 4 };
    const crowd = structuredClone(g);
    for (let i = 0; i < players * 5; i++) {
      const spot = launchSpot(crowd);
      assert.ok(spot);
      crowd.dogs.push(spot);
    }
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < players * 5; i++) {
        assert.equal(turn(g), (round + i) % players);
        assert.ok(throwDog(g, ((i % 5) - 2) * .18, .62 + .08 * (i % 4)));
        settle(g);
      }
      assert.equal(g.ends[round].distances.length, players);
      assert.ok(g.ends[round].winner === null || g.ends[round].winner < players);
      assert.equal(g.dogs.filter(dog => dog.team === players - 1).length, 5);
      assert.equal(nextRound(g), round < 2);
    }
    assert.equal(totals(g).length, players);
    assert.ok(restoreMatch(JSON.parse(JSON.stringify(g))));
  }
});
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
test('spent toots survive reloads and refill once per player at the start of the next round', () => {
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
  assert.ok(nextRound(g)); assert.deepEqual(g.toots, [true, true]);
  throwDog(g, 0, .7);
  assert.ok(emergencyToot(g));
  assert.equal(nextRound(g), false);
  assert.deepEqual(g.toots, [true, false]);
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
  delete old.stages;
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
  assert.equal(flicksInRound(scored), 10); assert.deepEqual(scored.ends, old.ends);
  assert.deepEqual(scored.toots, [true, true]);
  assert.equal(restoreMatch({ ...resumed, phase: 'aim', ends: [] }), null);
});
test('legs, rails, and stationary corgis change a slide on impact', () => {
  const g = fresh(); throwDog(g, 0, .72);
  const dog = g.dogs[0], leg = COURSES[0].legs[0];
  Object.assign(dog, { x: leg.x - leg.r - RADIUS - .2, y: leg.y, vx: 170, vy: 0 });
  assert.equal(tick(g), 'post'); assert.ok(dog.vx < 0);
  Object.assign(dog, { x: WIDTH - RADIUS - .2, y: 175, vx: 160, vy: 0 });
  assert.equal(tick(g), 'wall'); assert.ok(dog.vx < 0);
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

test('a lineup is stored independently, validated on import, and old saves keep their kitchen boards', () => {
  const ids = ['toy-box', 'window-seat', 'toy-box'];
  const g = newMatch('chosen-stages', 'duo', ids);
  ids[0] = 'hall-runner';
  assert.deepEqual(g.stages, ['toy-box', 'window-seat', 'toy-box']);
  assert.deepEqual(restoreMatch(JSON.parse(JSON.stringify(g))), g);
  assert.deepEqual([0, 1, 2].map(i => stageFor(g, i).id), g.stages);
  for (const bad of [undefined, [], ['hall-runner'], ['unknown', 'toy-box', 'ice-floes'], 'bad']) {
    assert.equal(restoreMatch({ ...g, stages: bad }), null);
  }
  assert.throws(() => newMatch('bad-lineup', 'duo', ['nope']), RangeError);
  for (const version of [1, 2]) {
    const old = { ...g, version }; delete old.stages;
    const loaded = restoreMatch(old);
    assert.ok(loaded);
    assert.deepEqual([0, 1, 2].map(i => stageFor(loaded, i).id), CLASSIC_LINEUP);
    assert.ok(!validMatch({ ...old, stages: HOUSE_MIX }));
  }
  const mixed = shuffledLineup(HOUSE_MIX, () => 0);
  assert.notDeepEqual(mixed, HOUSE_MIX);
  assert.ok(validLineup(mixed)); assert.equal(new Set(mixed).size, 3);
});

test('marked surfaces and bumpers change real slides', () => {
  const speed = id => {
    const g = newMatch('surface-test', 'duo', [id, id, id]);
    throwDog(g, 0, .5);
    Object.assign(g.dogs[0], { x: 400, y: 210, vx: 250, vy: 0 });
    for (let i = 0; i < 30; i++) tick(g);
    return g.dogs[0].vx;
  };
  assert.ok(speed('freezer-aisle') > speed('sunny-kitchen') + 15);
  assert.ok(speed('hall-runner') < speed('sunny-kitchen') - 30);
  const reboundSpeed = id => {
    const g = newMatch('bumper-test', 'duo', [id, id, id]);
    const post = stageFor(g).legs[0];
    throwDog(g, 0, .5);
    Object.assign(g.dogs[0], { x: post.x - post.r - RADIUS - .1, y: post.y, vx: 170, vy: 0 });
    assert.equal(tick(g), id === 'toy-box' ? 'bumper' : 'post'); return -g.dogs[0].vx;
  };
  assert.ok(reboundSpeed('toy-box') > reboundSpeed('sunny-kitchen') + 50);
});

test('every stage aims, simulates Pepper, scores and resumes on its own target', () => {
  for (const stage of STAGES) {
    const g = newMatch('every-rink', 'solo', [stage.id, stage.id, stage.id]);
    const target = stage.target;
    assert.equal(defaultAim(g).angle, Math.atan2(target.y - 210, target.x - 79));
    assert.equal(dragAt(stage, 79, 210), 162);
    const openLane = structuredClone(g);
    openLane.dogs.push({ x: 70, y: 330, vx: 0, vy: 0, team: 0 });
    const choice = pepperAim(openLane, () => .5);
    assert.ok(throwDog(openLane, choice.angle, choice.power)); settle(openLane);
    assert.ok(Math.hypot(openLane.dogs[1].x - target.x, openLane.dogs[1].y - target.y) < 67, stage.name);
    for (let i = 0; i < 10; i++) {
      const aim = i === 9 ? pepperAim(g, () => .5) : { angle: (i % 4 - 1.5) * .18, power: .58 + .04 * i };
      assert.ok(throwDog(g, aim.angle, aim.power));
      if (i === 0) assert.ok(emergencyToot(g));
      const resumed = restoreMatch(JSON.parse(JSON.stringify(g)));
      settle(g); settle(resumed);
      assert.deepEqual(resumed.ends, g.ends);
    }
    const distances = [0, 1].map(team => Math.min(...g.dogs.filter(d => d.team === team).map(d => Math.hypot(d.x-target.x, d.y-target.y))));
    assert.deepEqual(g.ends[0].distances, distances);
    assert.ok(nextRound(g)); assert.equal(stageFor(g).id, stage.id);
  }
});
