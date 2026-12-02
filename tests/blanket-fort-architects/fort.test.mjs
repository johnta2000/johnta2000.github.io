import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, SLOTS, change, emptyFort, inspect, pack, roofShape, stock, unpack } from '../../games/blanket-fort-architects/fort.mjs';
import { openingFort, stepFor } from '../../games/blanket-fort-architects/coach.mjs';
const room=ROOMS[0];

test('builders alternate only on legal moves and inventory follows the physical pieces',()=>{
  let f=emptyFort();
  assert.ok(change(f,room,'blanket',0,1).error);
  assert.ok(change(f,room,'move',0,1).error);
  assert.equal(f.turn,0);
  for(const [kind,spot] of [['b',0],['p',0],['p',1],['p',0]]) {
    const before=f; f=change(f,room,kind,spot).fort;
    assert.equal(f.turn,1-before.turn); assert.notEqual(before.stacks,f.stacks);
  }
  assert.ok(change(f,room,'b',0).error);
  f=change(f,room,'blanket',1,0).fort; assert.deepEqual(f.clips,[0,1]);
  const remaining=stock(f,room);
  f=change(f,room,'move',1,4).fort; assert.equal(f.clips,null);
  assert.deepEqual(stock(f,room),remaining);
  f=change(f,room,'lift',4).fort; assert.equal(stock(f,room).p,remaining.p+1);
});

test('a blueprint round-trips across devices and rejects impossible or excessive pieces',()=>{
  for(const raw of ['......0','bp..bpp..bp.04.1']) assert.equal(pack(unpack(raw,room)),raw);
  for(const raw of ['abc','bbbb.....0','bbb.bbb....0','b....p.01.0','b....p.40.0','.....00.2','b....p.04.3','b....p.00.0']) {
    assert.equal(unpack(raw,room),null,raw);
  }
});

test('the roof clears short posts and touches a sufficiently tall intermediate support',()=>{
  const f=unpack('bp..b..bp.04.0',room);
  let roof=roofShape(f,room,[130,0,12,0,130]);
  assert.deepEqual(roof.contacts,[0,4]); assert.ok(roof.heightAt(SLOTS[2])>12);
  roof=roofShape(f,room,[130,0,100,0,130]);
  assert.deepEqual(roof.contacts,[0,2,4]); assert.equal(roof.heightAt(SLOTS[2]),100);
  assert.equal(roof.heightAt(SLOTS[0]-5),0);
});

test('a slipping book lowers the roof, and putting it under the same pillow rescues Pepsi',()=>{
  const unstable=unpack('pb..pp..bb.04.0',room), snapshot=structuredClone(unstable);
  const before=inspect(unstable,room);
  assert.deepEqual(before.slips,[0]); assert.equal(before.dogs[0].status,'low');
  assert.match(before.note,/A slipped/); assert.deepEqual(unstable,snapshot);
  const after=inspect(unpack('bp..pp..bb.04.0',room),room);
  assert.equal(after.count,3); assert.deepEqual(after.slips,[]);
  assert.equal(inspect(unpack('bp..pp..bb.02.0',room),room).dogs[2].status,'outside');
});

test('each room can shelter the three corgis with its own finite kit, with reproducible results',()=>{
  const solutions=['bp..bpp..bp.04.1','bp..bbp..bp.04.0','bpp..bbp..bp.04.1'];
  ROOMS.forEach((r,i)=>{
    const f=unpack(solutions[i],r); assert.ok(f);
    const result=inspect(f,r); assert.equal(result.count,3);
    assert.deepEqual(inspect(unpack(pack(f),r),r),result);
  });
});
test('Pepper gets the surviving window only when the other bays fail during a slip',()=>{
  const r=inspect(unpack('b..bpp..pb.04.1',room),room);
  assert.equal(r.windowSeat,true); assert.deepEqual(r.slips,[4]);
  assert.deepEqual(r.dogs.map(d=>d.status),['low','cozy','low']);
});

test('the opening teaches width then height through two real edits',()=>{
  let fort=openingFort(0);
  for(const [kind,target,expected] of [
    ['blanket',4,['cozy','outside','outside']],['p',2,['cozy','low','cozy']],['test',undefined,['cozy','cozy','cozy']],
  ]) {
    const report=inspect(fort,room), step=stepFor(fort,room,report);
    assert.deepEqual(report.dogs.map(d=>d.status),expected);
    assert.equal(step.kind,kind); assert.equal(step.target,target);
    if(kind!=='test') fort=change(fort,room,kind,step.a,step.b).fort;
  }
});

test('help repairs existing narrow, full, crooked, empty and partially built forts using their own kits',()=>{
  const plans=['bbb.ppp.p...01.0','b..bpp..pb.04.1','pb..pp..bb.04.0','p..b..bp.24.1','ppp.bbb....01.0','......0'];
  for(const r of ROOMS) for(const plan of plans) {
    let fort=unpack(plan,r); if(!fort) continue;
    const seen=new Set();
    for(;;) {
      assert.ok(!seen.has(pack(fort)) && seen.size<24,plan+' '+r.id);
      seen.add(pack(fort));
      const step=stepFor(fort,r);
      if(step.kind==='test') break;
      const next=change(fort,r,step.kind,step.a,step.b);
      assert.ok(next.fort,step.label); fort=next.fort;
    }
    assert.equal(inspect(fort,r).count,3);
  }
});
