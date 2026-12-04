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
test('Affil HTML is decoded exactly once while the visible spelling and punctuation remain literal',async()=>{
 const {publishedText}=await import('../../../scripts/pdp-approvals/feed-text.mjs');
 assert.equal(publishedText('Members&rsquo; <a href="https://example.com/">terms &amp; rates</a>.'),'Members’ terms & rates.');
 assert.equal(publishedText('Show &amp;amp;.'),'Show &amp;.');
 assert.equal(publishedText('Members&#39; <strong>copy</strong><br>here.'),"Members' copy here.");
 assert.throws(()=>publishedText('<img alt="Unavailable text">'),/needs review/);
 assert.throws(()=>publishedText('<span hidden>Hidden</span>'),/needs review/);
});

const bundle=buildSync({entryPoints:[path.resolve(__dirname,'../../../convex/pdpCopyChecks.ts')],bundle:true,write:false,platform:'node',format:'cjs'});
const backend={exports:{}};new Function('module','exports','require',bundle.outputFiles[0].text)(backend,backend.exports,require);
const api=backend.exports;
function fixture() {
  const now=Date.now(),record={key:'synthetic',version:3,value:{name:'Synthetic card',liveUrl:'https://nextcard.com/cards/synthetic',
    references:{desktop:{fileKey:'approved',pdfPage:'2'}},supportingReferences:[{device:'desktop',surface:'marketplace',reference:{fileKey:'market',pdfPage:'1'}}]}};
  const data={pdpApprovals:[record],pdpCopyTargets:[],pdpCopyBaselines:[],pdpCopyObservations:[],pdpCopyProposals:[],
    pdpCopyCampaigns:[{recordKey:'synthetic',recordName:'Synthetic card',liveUrl:record.value.liveUrl,syncedAt:now,
      terms:[{version:2,publishedAt:now-3600000,expiresAt:null,sourceUrl:'https://app.affil.ai/products/test',bullets:['It’s approved.']}]}],
    pdpApprovalFiles:[{key:'approved',recordKey:'synthetic',device:'desktop',storageId:'file'}]};
  const ctx={auth:{getUserIdentity:async()=>({subject:'tester',issuer:'https://clerk.john-ta.com',email:'john@affil.ai',emailVerified:true})},
    db:{system:{get:async()=>({sha256:'digest'})},insert:async(name,row)=>{data[name].push(row);},
      query(name){let rows=[...data[name]];const q={eq(k,val){rows=rows.filter(r=>r[k]===val);return q;}};
        const query={withIndex(_,build){build(q);return query;},order(){rows.reverse();return query;},first:async()=>rows[0]||null,unique:async()=>rows[0]||null,
          paginate:async()=>({page:rows,isDone:true,continueCursor:''})};return query;}}};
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

test('only an owner can recover a scan and coverage requires a current observation on both devices',async()=>{
  const {ctx,target,record,now}=fixture();
  const inspect=()=>api.ownerScanPage._handler(ctx,{cursor:null,checkedSince:now});
  const item={...target,version:record.version,liveUrl:record.value.liveUrl,checkedAt:now,outcome:{bullets:['It’s approved.']}};
  const batch={run:'local-39f13185-3d3c-4da7-82f4-6dd1bf9e1933',items:[item]};
  assert.equal((await inspect()).records[0].fresh,false);
  await assert.rejects(api.ownerSubmit._handler(ctx,{...batch,run:'12345-1'}),/Invalid local scan identifier/);
  await api.ownerSubmit._handler(ctx,batch);
  assert.equal((await inspect()).records[0].fresh,false);
  await api.ownerSubmit._handler(ctx,{...batch,items:[{...item,device:'mobile',outcome:{error:'not-found'}}]});
  assert.equal((await inspect()).records[0].fresh,true);
  record.version++;
  assert.equal((await inspect()).records[0].fresh,false);
  ctx.auth.getUserIdentity=async()=>null;
  await assert.rejects(inspect(),/not authorized/);
  await assert.rejects(api.ownerSubmit._handler(ctx,batch),/not authorized/);
});

test('delayed hosted retries use the last window until the next one opens',async()=>{
  const {latestScheduledScanStart}=await import('../../../scripts/pdp-approvals/scan.mjs');
  const previous=Date.parse('2026-12-03T15:17:00Z');
  for (const time of ['08:47:06','08:55:15','15:16:59']) {
    assert.equal(latestScheduledScanStart(new Date('2026-12-04T'+time+'Z')),previous);
  }
  const next=Date.parse('2026-12-04T15:17:00Z');
  assert.equal(latestScheduledScanStart(new Date(next)),next);
});

test('scheduled retries confirm coverage across all inventory pages before skipping Chrome',async()=>{
  const {dailyScanStart,hasFreshCoverage}=await import('../../../scripts/pdp-approvals/scan.mjs');
  const cutoff=Date.parse('2026-12-02T15:17:00Z');
  assert.equal(dailyScanStart(new Date('2026-12-02T09:30:00-08:00')),cutoff);
  const inspect=last=>hasFreshCoverage((name,args)=>{
    assert.equal(name,'scanPage');
    assert.equal(args.checkedSince,cutoff);
    if(args.cursor===null)return {records:[{fresh:true}],cursor:'page-2',done:false};
    assert.equal(args.cursor,'page-2');
    return {records:[{fresh:last}],done:true};
  },cutoff);
  assert.equal(await inspect(true),true);
  assert.equal(await inspect(false),false);
  assert.equal(await hasFreshCoverage(()=>({records:[],done:true}),cutoff),false);
  await assert.rejects(hasFreshCoverage(()=>({records:[],cursor:'same',done:false}),cutoff),/stopped advancing/);
});

test('an offer uses the current verified PDF until launch and requires a fresh page read after switching',async()=>{
 const {ctx,record,source,target,data}=fixture();
 record.value.supportingReferences.push({device:'desktop',surface:'pdp',reference:{fileKey:'upcoming',pdfPage:'2'}});
 data.pdpApprovalFiles.push({...data.pdpApprovalFiles[0],key:'upcoming'});
 await api.saveBaseline._handler(ctx,source);
 await api.saveBaseline._handler(ctx,{...source,fileKey:'upcoming',bullets:['The next offer.']});
 const read=(reference)=>api.review._handler(ctx,{...target,...(reference?{reference}:{})});
 const time=Date.now(),args={recordKey:record.key,recordVersion:record.version,effectiveAt:time+86400000,devices:[
  {device:'desktop',fromFile:'approved',toFile:'upcoming',expectedFile:'approved',expectedSchedule:null}]};
 const item={...target,version:record.version,liveUrl:record.value.liveUrl,checkedAt:time,outcome:{bullets:source.bullets}};
 await api.recordBatch._handler(ctx,{run:'before',items:[item]});
 await assert.rejects(api.scheduleDailyReferences._handler(ctx,{...args,devices:[{...args.devices[0],expectedFile:'other'}]}),/changed/);
 await assert.rejects(api.scheduleDailyReferences._handler(ctx,{...args,devices:[{...args.devices[0],toFile:'market'}]}),/transcriptions/);
 await api.scheduleDailyReferences._handler(ctx,args);await api.scheduleDailyReferences._handler(ctx,args);
 assert.equal(data.pdpCopyTargets.length,1);
 assert.equal((await read()).gateStatus,'match');assert.equal((await read()).dailyFile,'approved');
 assert.equal((await read('upcoming')).status,'mismatch');
 await assert.rejects(api.selectDailyReference._handler(ctx,{...target,fileKey:'upcoming',expectedFile:'approved',recordVersion:record.version}),/future/);
 const launch=time-1;data.pdpCopyTargets[0].scheduled.effectiveAt=launch;data.pdpCopyObservations[0].checkedAt=launch-1;
 assert.equal((await read()).status,'pending');assert.equal((await read()).dailyFile,'upcoming');
 await api.recordBatch._handler(ctx,{run:'after',items:[{...item,checkedAt:Date.now()}]});
 assert.equal((await read()).status,'mismatch');
 data.pdpCopyObservations.at(-1).outcome.bullets=['The next offer.'];
 assert.equal((await read()).gateStatus,'issuer-mismatch');
 data.pdpCopyCampaigns[0].terms[0].bullets=['The next offer.'];
 assert.equal((await read()).gateStatus,'match');
 ctx.auth.getUserIdentity=async()=>null;await assert.rejects(api.scheduleDailyReferences._handler(ctx,args),/not authorized/);
});

test('the live APR fields or Highlights select the device PDF without masking punctuation, rates or missing bullets',async()=>{
 const {ctx,record,source,target,data}=fixture();
 const terms=['Members’ rewards.'],live=[...terms,'0% Intro APR then 12.34% variable APR.'];
 const issuer=data.pdpCopyCampaigns[0].terms[0];issuer.bullets=live;
 record.value.references.desktop.approvalVersion='see-terms-pdp-desktop.pdf';
 const other={device:'desktop',surface:'pdp',label:'XX.XX PDP',reference:{fileKey:'numeric',pdfPage:'3'}};
 record.value.supportingReferences.push(other,{...other,device:'mobile',reference:{fileKey:'phone'}},
   {...other,surface:'marketplace',reference:{fileKey:'marketplace'}});
 data.pdpApprovalFiles.push({...data.pdpApprovalFiles[0],key:'numeric'});
 await api.saveBaseline._handler(ctx,{...source,bullets:terms});
 await api.saveBaseline._handler(ctx,{...source,fileKey:'numeric',page:3,bullets:[...terms,'X% Intro APR then XX.XX% variable APR.']});
 let run=0;
 const observe=async(bullets,aprSummary)=>{
   const item={...target,version:record.version,liveUrl:record.value.liveUrl,checkedAt:Date.now(),outcome:{bullets,...(aprSummary?{aprSummary}:{})}};
   await api.recordBatch._handler(ctx,{run:String(++run),items:[item]});
   return api.review._handler(ctx,target);
 };
 for(const summary of ['no-numeric','numeric',undefined]){
   const r=await observe(live,summary);
   assert.deepEqual(r.apr,{status:'selected',display:'numeric',fileKey:'numeric'});
   assert.equal(r.dailyFile,'numeric');assert.equal(r.page,3);assert.equal(r.status,'rates');assert.equal(r.gateStatus,'match');
 }
 const alternate=await api.review._handler(ctx,{...target,reference:'approved'});
 assert.equal(alternate.dailyFile,'numeric');assert.equal(alternate.fileKey,'approved');assert.equal(alternate.status,'mismatch');
 await assert.rejects(api.selectDailyReference._handler(ctx,{...target,fileKey:'approved',expectedFile:'numeric',recordVersion:3}),/APR display/);
 for(const changed of [['Members rewards.',live[1]],[terms[0],live[1].replace('12.34','12.35')]]){
   const r=await observe(changed,'numeric');assert.equal(r.fileKey,'numeric');assert.equal(r.gateStatus,'issuer-mismatch');
 }
 const missing=await observe(terms,'numeric');
 assert.equal(missing.fileKey,'numeric');assert.equal(missing.status,'mismatch');assert.equal(missing.gateStatus,'issuer-mismatch');
 const hidden=await observe(terms,'no-numeric');
 assert.equal(hidden.fileKey,'approved');assert.equal(hidden.status,'match');assert.equal(hidden.gateStatus,'issuer-mismatch');
 issuer.bullets=terms;
 const noRate=await observe(terms,'no-numeric');assert.equal(noRate.gateStatus,'match');assert.equal(noRate.apr.display,'no-numeric');
 const legacy=await observe(terms,undefined);assert.equal(legacy.dailyFile,'');assert.equal(legacy.gateStatus,'apr-unknown');
 const unrelated=await observe(['Earn 3% cash back. See terms for APR.'],'no-numeric');assert.equal(unrelated.dailyFile,'approved');
 assert.equal((await observe(['Earn 3% cash back. Your APR varies.'],'no-numeric')).status,'apr-unknown');
 await observe(live,'numeric');
 const proposal={...target,fileKey:'approved',requestId:'00000000-0000-4000-8000-000000000002',recordVersion:3,bullets:terms};
 await api.saveProposal._handler(ctx,proposal);
 const proposed=await api.readProposal._handler(ctx,{...target,fileKey:'approved',requestId:proposal.requestId});
 assert.equal(proposed.status,'match');assert.equal(proposed.apr.display,'numeric');assert.equal(proposed.gateStatus,'apr-reference');
 issuer.bullets=live;
 record.value.supportingReferences.push({...other,reference:{fileKey:'duplicate'}});
 const ambiguous=await observe(live,'numeric');assert.equal(ambiguous.dailyFile,'');assert.equal(ambiguous.apr.status,'ambiguous');
 record.value.supportingReferences=record.value.supportingReferences.filter(s=>s.surface!=='pdp' || s.device==='mobile');
 const absent=await observe(live,'numeric');assert.equal(absent.gateStatus,'apr-reference');assert.equal(absent.apr.status,'missing');
});

test('a published campaign verifies rate placeholders only when the entire live list matches, and expires independently',async()=>{
 const {ctx,source,target,record,data}=fixture();
 const feed=data.pdpCopyCampaigns[0],term=feed.terms[0];
 await api.saveBaseline._handler(ctx,{...source,bullets:['The rate that’s currently XX.XX% applies.']});
 const copy=['The rate that’s currently 12.34% applies.'];term.bullets=copy;
 const item={...target,version:3,liveUrl:record.value.liveUrl,checkedAt:Date.now(),outcome:{bullets:copy}};
 await api.recordBatch._handler(ctx,{run:'1-1',items:[item]});
 const read=()=>api.review._handler(ctx,target);let r=await read();
 assert.equal(r.status,'rates');assert.equal(r.campaign.status,'match');assert.equal(r.gateStatus,'match');
 data.pdpCopyObservations[0].outcome.bullets=['The rate thats currently 12.34% applies.'];
 r=await read();assert.equal(r.gateStatus,'issuer-mismatch');assert.equal(r.status,'mismatch');
 const approvedAt=data.pdpCopyBaselines[0].reviewedAt;
 data.pdpCopyBaselines[0].reviewedAt=item.checkedAt+1;
 r=await read();assert.equal(r.status,'pending');assert.equal(r.gateStatus,'issuer-mismatch');
 data.pdpCopyBaselines[0].reviewedAt=approvedAt;
 data.pdpCopyObservations[0].outcome.bullets=copy;
 term.expiresAt=Date.now()-1;assert.equal((await read()).campaign.status,'no-terms');
 term.expiresAt=null;feed.syncedAt-=31*3600000;assert.equal((await read()).gateStatus,'source-review');
 feed.syncedAt=Date.now();feed.terms.push({...term,version:3});assert.equal((await read()).campaign.status,'ambiguous');
 feed.terms.pop();term.publishedAt=Date.now()+3600000;assert.equal((await read()).campaign.status,'no-terms');
});

test('campaign sync binds issuer links to the product, program and published version and restricts remapping',async()=>{
 const {ctx,data,record,now}=fixture();data.pdpCopyCampaigns=[];
 const productId='00000000-0000-4000-8000-000000000001',programProductId='00000000-0000-4000-8000-000000000002';
 const sourceUrl='https://app.affil.ai/products/'+productId+'?feedProgram='+programProductId+'&feedVersion=1';
 const terms=[{campaignId:'sample',version:1,publishedAt:now-60000,expiresAt:null,sourceUrl,bullets:['Members’ rewards.']}];
 const args={recordKey:record.key,productId,programProductId,retrievedAt:now,terms};
 const sync=fields=>api.syncCampaign._handler(ctx,{...args,...fields});
 for(const badUrl of [sourceUrl.replace('app.affil.ai','example.com'),sourceUrl.replace(productId,programProductId),
  sourceUrl.replace('feedProgram='+programProductId,'feedProgram='+productId),sourceUrl.replace('feedVersion=1','feedVersion=2')])
  await assert.rejects(sync({terms:[{...terms[0],sourceUrl:badUrl}]}),/provenance/);
 await assert.rejects(sync({retrievedAt:now-2*3600000}),/Fetch current/);
 await sync({});assert.equal(data.pdpCopyCampaigns.length,1);
 record.value.name='Changed target';
 await assert.rejects(sync({}),/mapping/);
 await sync({confirmRecordVersion:record.version});assert.equal(data.pdpCopyCampaigns.length,2);
 ctx.auth.getUserIdentity=async()=>null;
 await assert.rejects(sync({}),/not authorized/);
 await assert.rejects(api.mapping._handler(ctx,{recordKey:record.key}),/not authorized/);
});

test('proposed copy survives retries, uses both current references, and can never create a successful live scan',async()=>{
 const {ctx,record,source,target,data}=fixture();
 await api.saveBaseline._handler(ctx,source);
 const args={...target,fileKey:'approved',requestId:'00000000-0000-4000-8000-000000000001',recordVersion:record.version,bullets:['Its approved.']};
 const save=fields=>api.saveProposal._handler(ctx,{...args,...fields});
 const read=fields=>api.readProposal._handler(ctx,{...target,fileKey:args.fileKey,requestId:args.requestId,...fields});
 await assert.rejects(save({fileKey:'market'}),/selected PDF/);
 await assert.rejects(save({recordVersion:0}),/changed/);
 await save({});await save({});assert.equal(data.pdpCopyProposals.length,1);
 await assert.rejects(save({bullets:['Different']}),/already in use/);
 let result=await read({});assert.equal(result.gateStatus,'issuer-mismatch');
 assert.deepEqual(result.campaign.rows[0].parts.filter(p=>p.side==='approved'),[{value:'’',side:'approved'}]);
 assert.equal(result.status,'mismatch');assert.equal(data.pdpCopyObservations.length,0);
 assert.equal((await api.review._handler(ctx,target)).status,'pending');
 assert.equal((await api.review._handler(ctx,target)).latestProposal,args.requestId);
 await assert.rejects(read({device:'mobile'}),/unavailable/);await assert.rejects(read({fileKey:'market'}),/unavailable/);
 data.pdpCopyCampaigns[0].terms[0].bullets=['Its approved.'];
 result=await read({});assert.equal(result.campaign.status,'match');assert.equal(result.gateStatus,'mismatch');
 record.value.name='Other card';await assert.rejects(read({}),/unavailable/);record.value.name='Synthetic card';
 ctx.auth.getUserIdentity=async()=>null;await assert.rejects(read({}),/not authorized/);await assert.rejects(save({}),/not authorized/);
});
