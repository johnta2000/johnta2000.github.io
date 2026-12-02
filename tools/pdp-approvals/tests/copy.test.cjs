const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const path=require('node:path');
const {buildSync}=require('esbuild');
const code=buildSync({entryPoints:[path.resolve(__dirname,'../../../convex/lib/pdpCopy.ts')],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const moduleCopy={exports:{}};vm.runInNewContext(code,{module:moduleCopy,exports:moduleCopy.exports,require});
const {compareHighlights:compare}=moduleCopy.exports;

test('only visual whitespace is folded; punctuation, code points, wording and order are exact',()=>{
  assert.equal(compare(['Your\n rewards\u00a0don’t expire.'],['Your rewards don’t expire.']).status,'match');
  const approved='Your rewards don’t expire.';
  for(const live of ['Your rewards dont expire.','Your rewards don\'t expire.','your rewards don’t expire.',
    'Your rewards don’t expire','Your rewards don’t expire!','Your rewards don’t\u200b expire.']) {
    const r=compare([approved],[live]);assert.equal(r.status,'mismatch');assert.equal(r.rows[0].expectedNumber,1);
    assert.equal(r.rows[0].parts.filter(p=>p.side!=='live').map(p=>p.value).join(''),approved);
    assert.equal(r.rows[0].parts.filter(p=>p.side!=='approved').map(p=>p.value).join(''),live);
  }
  const typo=compare([approved],['Your rewards dont expire.']);
  assert.equal(typo.rows[0].parts.find(p=>p.side==='approved').value,'’');
  assert.equal(compare(['A','B','C'],['C','B','A']).status,'mismatch');
  assert.equal(compare(['A','B','C'],['A','C']).rows[0].kind,'missing');
  assert.equal(compare(['A','C'],['A','B','C']).rows[0].kind,'extra');
  assert.equal(compare(['A','A'],['A']).rows[0].kind,'missing');
  for(const r of [[],[''],['   ']])assert.throws(()=>compare(r,r));
});
test('rate placeholders never pass and a missing apostrophe in a variable-rate sentence remains a copy failure',()=>{
  const ref=['X% Intro APR for XX billing cycles. The rate that’s currently XX.XX% - XX.XX% will apply.'];
  const live=['0% Intro APR for 15 billing cycles. The rate that’s currently 12.34% - 23.45% will apply.'];
  assert.equal(compare(ref,live).status,'rates');
  assert.equal(compare(ref,ref).status,'mismatch');
  assert.equal(compare(ref,ref).matched,0);
  assert.equal(compare(ref,[live[0].replace('that’s','thats')]).status,'mismatch');
  assert.equal(compare(ref,[live[0].replace(' - ',' – ')]).status,'mismatch');
  assert.equal(compare(ref,[live[0].replace('12.34','12.3')]).status,'mismatch');
});

const bundle=buildSync({entryPoints:[path.resolve(__dirname,'../../../convex/pdpCopyChecks.ts')],bundle:true,write:false,platform:'node',format:'cjs'});
const backend={exports:{}};new Function('module','exports','require',bundle.outputFiles[0].text)(backend,backend.exports,require);
const api=backend.exports;
function fixture() {
  const now=Date.now(),record={key:'synthetic',version:3,value:{liveUrl:'https://nextcard.com/cards/synthetic',
    references:{desktop:{fileKey:'approved',pdfPage:'2'}},supportingReferences:[{device:'desktop',surface:'marketplace',reference:{fileKey:'market',pdfPage:'1'}}]}};
  const data={pdpApprovals:[record],pdpCopyTargets:[],pdpCopyBaselines:[],pdpCopyObservations:[],
    pdpApprovalFiles:[{key:'approved',recordKey:'synthetic',device:'desktop',storageId:'file'}]};
  const ctx={auth:{getUserIdentity:async()=>({subject:'tester',issuer:'https://clerk.john-ta.com',email:'john@affil.ai',emailVerified:true})},
    db:{system:{get:async()=>({sha256:'digest'})},insert:async(name,row)=>{data[name].push(row);},
      query(name){let rows=[...data[name]];const q={eq(k,val){rows=rows.filter(r=>r[k]===val);return q;}};
        const query={withIndex(_,build){build(q);return query;},order(){rows.reverse();return query;},first:async()=>rows[0]||null,unique:async()=>rows[0]||null};return query;}}};
  const target={recordKey:record.key,device:'desktop'},source={...target,fileKey:'approved',page:2,sha256:'digest',bullets:['It’s approved.'],expectedRevision:0};
  return {ctx,target,source,now,record,data};
}
test('verbatim baselines bind to the approved PDF, fingerprint, page and device and require owner access',async()=>{
  const {ctx,source,target,data}=fixture();
  for(const wrong of [{fileKey:'market',page:1},{page:1},{device:'mobile'},{sha256:'other'}])
    await assert.rejects(api.saveBaseline._handler(ctx,{...source,...wrong}));
  await api.saveBaseline._handler(ctx,source);await api.saveBaseline._handler(ctx,source);
  assert.equal(data.pdpCopyBaselines.length,1);
  await assert.rejects(api.saveBaseline._handler(ctx,{...source,bullets:['Changed.']}),/newer revision/);
  ctx.auth.getUserIdentity=async()=>null;
  for(const [fn,args] of [[api.review,target],[api.overview,{cursor:null}],[api.saveBaseline,source]])
    await assert.rejects(fn._handler(ctx,args),/not authorized/);
});
test('missing, failed, stale and superseded observations cannot yield a current match, and retries are idempotent',async()=>{
  const {ctx,source,target,record,data}=fixture();
  const read=()=>api.review._handler(ctx,target);
  assert.equal((await read()).status,'pending');await api.saveBaseline._handler(ctx,source);
  const item={...target,version:3,liveUrl:record.value.liveUrl,checkedAt:Date.now(),outcome:{bullets:source.bullets}};
  const batch={run:'1-1',items:[item]};
  assert.equal((await api.recordBatch._handler(ctx,batch)).match,1);
  await api.recordBatch._handler(ctx,batch);assert.equal(data.pdpCopyObservations.length,1);
  assert.equal((await read()).status,'match');
  data.pdpCopyObservations[0].checkedAt-=31*3600000;
  assert.equal((await read()).stale,true);
  await api.recordBatch._handler(ctx,{run:'2-1',items:[{...item,outcome:{error:'section'}}]});
  assert.equal((await read()).status,'error');
  record.version++;assert.equal((await read()).status,'pending');
  assert.equal((await api.recordBatch._handler(ctx,{run:'3-1',items:[item]})).pending,1);
});
