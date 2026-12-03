import test from 'node:test';
import assert from 'node:assert/strict';
import { BISCUIT, GOAL, GUEST, STRIKER, TICK, WALL, WIN, newMatch, tick } from '../../games/biscuit-hockey/hockey.mjs';
import { pack, unpack } from '../../games/biscuit-hockey/matches.mjs';

const idle = [null, null];
function live() {
  const s = newMatch();
  s.phase = 'live'; s.time = 0;
  return s;
}
function run(s, frames, targets = idle, say) {
  for (let i = 0; i < frames; i++) tick(s, targets, say);
}
function movePuck(s, x, y, vx, vy = 0) { Object.assign(s.puck, { x, y, vx, vy }); }

test('two strikers can move simultaneously and each stays inside its own half and the rails', () => {
  const s = newMatch();
  run(s, 110, [{x:950,y:0},{x:0,y:500}]);
  assert.deepEqual(s.paddles.map(p => [p.x,p.y]), [[500-STRIKER,WALL.top+STRIKER],[500+STRIKER,WALL.bottom-STRIKER]]);
  run(s, 30, [null,{x:825,y:250}]);
  assert.equal(s.paddles[0].x,460);
  assert.equal(s.paddles[1].x,825);
});

test('a swiping striker transfers velocity, a stationary one blocks, and a fast shot cannot tunnel', () => {
  const s = live();
  s.paddles[0].x = 428;
  movePuck(s,492,250,0);
  tick(s,[{x:460,y:250},null]);
  assert.ok(s.puck.vx > 600 && s.puck.vx <= 1130);
  s.paddles[1].x = 805;
  for(let i=0;i<80 && s.puck.vx>0;i++) tick(s,idle);
  assert.ok(s.puck.vx < -300);
  assert.deepEqual(s.scores,[0,0]);
});

test('rail and goalpost rebounds stay live; the whole biscuit must clear a goal line', () => {
  const s = live();
  movePuck(s,500,WALL.top+BISCUIT+1,0,-640); tick(s,idle); assert.ok(s.puck.vy>0);
  movePuck(s,WALL.right-24,90,780); tick(s,idle); assert.ok(s.puck.vx<0);
  movePuck(s,WALL.right-24,GOAL.top+6,680); tick(s,idle); assert.ok(s.puck.vx<0 && s.puck.vy>0);
  movePuck(s,WALL.right+6,250,300);
  tick(s,idle); assert.deepEqual(s.scores,[0,0]);
  run(s,10); assert.deepEqual(s.scores,[1,0]); assert.equal(s.phase,'goal');
  run(s,240); assert.equal(s.phase,'live'); assert.deepEqual(s.scores,[1,0]); assert.ok(s.puck.vx>0);
  movePuck(s,WALL.left-20,250,-720); tick(s,idle);
  assert.deepEqual(s.scores,[1,1]); assert.equal(s.scorer,1);
});

test('Pee rolls up to the moving biscuit, carries it as a larger puck for five seconds, then exits', () => {
  const s=live(), events=[];
  s.pee.time=.02; movePuck(s,575,240,115,30);
  let grabbed, dropped;
  for(let i=0;i<1200;i++) {
    tick(s,idle,event=>{
      events.push(event);
      if(event==='steal') grabbed=i;
      if(event==='drop') dropped=i;
    });
    if(dropped!==undefined && s.pee.mode==='away') break;
  }
  assert.ok(events.indexOf('arrive') < events.indexOf('steal'));
  assert.ok(Math.abs((dropped-grabbed)*TICK-5)<=TICK+.00001);
  assert.equal(s.pee.mode,'away');
  for(const dog of [false,true]) {
    const t=live(); if(dog) Object.assign(t.pee,{mode:'puck',time:4});
    movePuck(t,t.paddles[0].x+68,250,-240); tick(t,idle);
    assert.equal(t.puck.vx>0,dog);
  }
});

test('scoring the whole dog gives one goal, ends a match at five, and survives restoration', () => {
  const s=live();s.scores=[WIN-1,3];s.scorer=1;
  Object.assign(s.pee,{mode:'puck',time:4,visits:1});
  movePuck(s,WALL.right+BISCUIT+1,250,250);
  tick(s,idle); assert.equal(s.phase,'live'); assert.ok(s.puck.x<WALL.right+GUEST);
  run(s,10); assert.equal(s.phase,'finished'); assert.deepEqual(s.scores,[5,3]); assert.equal(s.lastDogGoal,true);
  const frozen=pack(s); run(s,300); assert.equal(pack(s),frozen); assert.equal(pack(unpack(frozen)),frozen);
});

test('portable snapshots accept every phase and reject malformed and impossible states', () => {
  const s=newMatch();
  for(let i=0;i<2400;i++) {
    tick(s,idle);
    const saved=pack(s);
    assert.equal(pack(unpack(saved)),saved);
  }
  assert.equal(unpack('1.invalid.old'),null);
  assert.equal(unpack('1.'.repeat(1500)),null);
  s.scores=[5,5];assert.equal(unpack(pack(s)),null);
  s.scores=[0,0];s.paddles[0].x=875;assert.equal(unpack(pack(s)),null);
});
