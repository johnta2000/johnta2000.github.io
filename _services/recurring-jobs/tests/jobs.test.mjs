import {test} from 'node:test';
import assert from 'node:assert/strict';
import {change,replace} from '../convex/jobs.js';
const job={id:'fixture',name:'Test job',thread:'10000000-0000-4000-8000-000000000001',
  model:'gpt-6.3-astra',status:'ACTIVE',schedule:'Every 6 hours',adjustable:true};
function mock(){
  const inventory={checkedAt:100,jobs:[job]};
  const requests=[];
  const ctx={auth:{getUserIdentity:async()=>({issuer:'https://clerk.john-ta.com',subject:'owner',email:'john@affil.ai'})},
    db:{query:name=>name==='inventory'?{unique:()=>inventory}:{withIndex:()=>({unique:()=>requests[0]}),collect:()=>requests},
      insert:(_,body)=>requests.push({...body,_id:'r'}),patch:(id,data)=>Object.assign(id==='r'?requests[0]:inventory,data)}};
  return {ctx,requests,inventory};
}
test('Reject unauthorized, stale, custom, invalid and shared changes',async()=>{
  const {ctx,inventory}=mock(),args={ids:['fixture'],checkedAt:100};
  for(const patch of [{status:'DELETE'},{model:'invalid'},{hours:0},{hours:2,checkedAt:0},{}])
    await assert.rejects(change._handler(ctx,{...args,...patch}));
  inventory.jobs=[{...job,adjustable:false},{...job,id:'second'}];
  await assert.rejects(change._handler(ctx,{...args,hours:12}));
  await assert.rejects(change._handler(ctx,{...args,effort:'low'}));
  ctx.auth.getUserIdentity=()=>null;
  await assert.rejects(change._handler(ctx,{...args,status:'PAUSED'}));
});
test('Confirm only after all effective settings match',async()=>{
  const {ctx,requests}=mock();
  const args={ids:['fixture'],checkedAt:100,hours:12,model:'gpt-6.2-sol',effort:'low',status:'PAUSED'};
  assert.equal(await change._handler(ctx,args),1);
  await assert.rejects(change._handler(ctx,args));
  const partially={...job,model:args.model,reasoningEffort:'low'};
  await replace._handler(ctx,{jobs:[partially],checkedAt:Date.now()+1});
  assert.equal(requests[0].state,'pending');
  await replace._handler(ctx,{jobs:[{...partially,status:'PAUSED',schedule:'Every 12 hours'}],checkedAt:Date.now()+3});
  assert.equal(requests[0].state,'confirmed');
});
test('Local reports only accept timing and status changes',async()=>{
  const {ctx,inventory,requests}=mock();
  inventory.jobs=[{...job,localRun:{},model:'mac-script'}];
  const args={ids:['fixture'],checkedAt:100};
  await assert.rejects(change._handler(ctx,{...args,model:'gpt-6.3-astra'}));
  await assert.rejects(change._handler(ctx,{...args,effort:'low'}));
  await change._handler(ctx,{...args,hours:12,status:'PAUSED'});
  assert.equal(requests[0].hours,12);
});
