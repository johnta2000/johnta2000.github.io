import { anyApi, paginationOptsValidator, type PaginationOptions } from 'convex/server';
import { v, type Infer } from 'convex/values';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { query, mutation, internalQuery, internalMutation, action } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { requireOwner } from './pdpApprovals';
import { device, observation, campaignTerm, scheduledReference } from './pdpCopyTables';
import { checkedBullets, compareHighlights, staleAfter } from './lib/pdpCopy';
import { aprVariant, aprReference, liveAprDisplay } from './lib/pdpApr';

import { publicPdpUrl } from './lib/pdpUrl.mjs';

type Device = Infer<typeof device>;
const target = {recordKey:v.string(), device};
const funcs = anyApi.pdpCopyChecks;
const findRecord = (ctx:QueryCtx, key:string) =>
  ctx.db.query('pdpApprovals').withIndex('by_key', q=>q.eq('key',key)).unique();
const targetRow = (ctx:QueryCtx, key:string, d:Device) =>
  ctx.db.query('pdpCopyTargets').withIndex('by_target', q=>q.eq('recordKey',key).eq('device',d)).unique();
const campaignRow=(ctx:QueryCtx,key:string)=>ctx.db.query('pdpCopyCampaigns')
  .withIndex('by_record',q=>q.eq('recordKey',key)).order('desc').first();
const observationFor=(ctx:QueryCtx,key:string,d:Device)=>
  ctx.db.query('pdpCopyObservations').withIndex('by_target_time',q=>q.eq('recordKey',key).eq('device',d)).order('desc').first();

export const syncCampaign=mutation({args:{recordKey:v.string(),productId:v.string(),programProductId:v.string(),
  retrievedAt:v.number(),terms:v.array(campaignTerm),confirmRecordVersion:v.optional(v.number())},handler:async(ctx,args)=>{
  await requireOwner(ctx);
  const rec=await findRecord(ctx,args.recordKey), now=Date.now();
  if(!rec || rec.value.archived || args.retrievedAt<now-3600000 || args.retrievedAt>now+60000 ||
    !Number.isSafeInteger(args.retrievedAt) || args.terms.length>12)throw Error('Fetch current Affil terms for this active PDP.');
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if(!uuid.test(args.productId) || !uuid.test(args.programProductId))throw Error('Invalid Affil product identity.');
  const old=await campaignRow(ctx,rec.key);
  const remap=old && (old.productId!==args.productId || old.programProductId!==args.programProductId ||
    old.recordName!==rec.value.name || old.liveUrl!==rec.value.liveUrl);
  if(remap && args.confirmRecordVersion!==rec.version)
    throw Error('The mapped product changed. Review the product mapping before syncing.');
  const terms=args.terms.map(t=>{
    const u=new URL(t.sourceUrl);
    if(u.origin!=='https://app.affil.ai' || u.username || u.password || u.pathname!=='/products/'+args.productId ||
      u.searchParams.get('feedProgram')!==args.programProductId || u.searchParams.get('feedVersion')!==String(t.version) ||
      !t.campaignId || t.campaignId.length>150 || !Number.isSafeInteger(t.version) || t.version<1 ||
      !Number.isSafeInteger(t.publishedAt) || t.publishedAt<=0 || (t.expiresAt!==null && !Number.isSafeInteger(t.expiresAt)))
      throw Error('Invalid published campaign provenance.');
    return {...t,bullets:t.bullets.length?checkedBullets(t.bullets):[]};
  }).sort((a,b)=>a.campaignId.localeCompare(b.campaignId)||a.version-b.version);
  if(old && old.syncedAt>args.retrievedAt)return;
  if(old && !remap && JSON.stringify(old.terms)===JSON.stringify(terms))await ctx.db.patch(old._id,{syncedAt:args.retrievedAt});
  else await ctx.db.insert('pdpCopyCampaigns',{recordKey:rec.key,productId:args.productId,programProductId:args.programProductId,
    recordName:rec.value.name,liveUrl:rec.value.liveUrl,terms,syncedAt:args.retrievedAt});
}});
export const mapping=query({args:{recordKey:v.string()},handler:async(ctx,{recordKey})=>{
  await requireOwner(ctx);const row=await campaignRow(ctx,recordKey);
  return row?{productId:row.productId,programProductId:row.programProductId,recordName:row.recordName}:null;
}});
function sources(record:Doc<'pdpApprovals'>, d:Device) {
  const value=record.value, primary=value.references?.[d];
  return [{reference:primary,label:''}, ...(value.supportingReferences || []).filter(r=>r.device===d && r.surface==='pdp')]
    .flatMap(({reference:ref,label})=>ref?.fileKey?[{fileKey:ref.fileKey,page:Number(ref.pdfPage||1),
      variant:aprVariant([label,ref.approvalVersion])}]:[]);
}
const baseline = (ctx:QueryCtx, key:string, d:Device, file:string, page:number) =>
  ctx.db.query('pdpCopyBaselines').withIndex('by_source',q=>q.eq('recordKey',key).eq('device',d)
    .eq('fileKey',file).eq('page',page)).order('desc').first();

export const saveBaseline = mutation({
  args:{...target,fileKey:v.string(),page:v.number(),sha256:v.string(),bullets:v.array(v.string()),expectedRevision:v.number()},
  handler:async(ctx,args)=>{
    const owner=await requireOwner(ctx), record=await findRecord(ctx,args.recordKey);
    if (!record || record.value.archived || !sources(record,args.device).some(s=>s.fileKey===args.fileKey && s.page===args.page))
      throw Error('The selected PDP, device, PDF or page has changed. Reopen the approval.');
    const file=await ctx.db.query('pdpApprovalFiles').withIndex('by_key',q=>q.eq('key',args.fileKey)).unique();
    if (!file || file.recordKey!==args.recordKey || file.device!==args.device ||
        (await ctx.db.system.get(file.storageId))?.sha256!==args.sha256) throw Error('The PDF fingerprint does not match.');
    const bullets=checkedBullets(args.bullets), old=await baseline(ctx,args.recordKey,args.device,args.fileKey,args.page);
    if (old && old.sha256===args.sha256 && JSON.stringify(old.bullets)===JSON.stringify(bullets)) return old.revision;
    if ((old?.revision || 0)!==args.expectedRevision) throw Error('This transcription has a newer revision.');
    const revision=args.expectedRevision+1;
    await ctx.db.insert('pdpCopyBaselines',{recordKey:args.recordKey,device:args.device,fileKey:args.fileKey,
      page:args.page,sha256:args.sha256,bullets,revision,reviewedAt:Date.now(),reviewedBy:owner});
    return revision;
  }
});

function dailyFile(row:Doc<'pdpCopyTargets'>|null,primary:string,now:number) {
  return row?.scheduled && row.scheduled.effectiveAt<=now ? row.scheduled.fileKey : row?.fileKey ?? primary;
}

export const scheduleDailyReferences=mutation({args:{recordKey:v.string(),recordVersion:v.number(),effectiveAt:v.number(),
  devices:v.array(v.object({device,fromFile:v.string(),toFile:v.string(),expectedFile:v.string(),
    expectedSchedule:v.union(v.null(),scheduledReference)}))},handler:async(ctx,args)=>{
  await requireOwner(ctx);
  const rec=await findRecord(ctx,args.recordKey),now=Date.now();
  if(!rec || rec.value.archived || rec.version!==args.recordVersion)throw Error('The PDP changed. Reload the record.');
  if(!Number.isSafeInteger(args.effectiveAt) || args.effectiveAt<=now || !args.devices.length || args.devices.length>2 ||
    new Set(args.devices.map(d=>d.device)).size!==args.devices.length)throw Error('Choose a future effective date and distinct devices.');
  for(const entry of args.devices){
    if(entry.fromFile===entry.toFile)throw Error('The current and upcoming references must be distinct.');
    const available=sources(rec,entry.device);
    for(const key of [entry.fromFile,entry.toFile]){
      const source=available.find(s=>s.fileKey===key);
      if(!source || !await baseline(ctx,rec.key,entry.device,key,source.page))throw Error('Verify both PDF transcriptions for this device first.');
    }
    const row=await targetRow(ctx,rec.key,entry.device),prior=row?.scheduled;
    if(row?.fileKey===entry.fromFile && prior?.fileKey===entry.toFile && prior.effectiveAt===args.effectiveAt)continue;
    if(dailyFile(row,rec.value.references?.[entry.device]?.fileKey??'',now)!==entry.expectedFile ||
      (prior?.fileKey??null)!==(entry.expectedSchedule?.fileKey??null) ||
      (prior?.effectiveAt??null)!==(entry.expectedSchedule?.effectiveAt??null))throw Error('The daily reference or its schedule changed. Reload the check.');
    const changes={fileKey:entry.fromFile,scheduled:{fileKey:entry.toFile,effectiveAt:args.effectiveAt}};
    if(row)await ctx.db.patch(row._id,changes);
    else await ctx.db.insert('pdpCopyTargets',{recordKey:rec.key,device:entry.device,...changes});
  }
}});
export const selectDailyReference = mutation({
  args:{...target,fileKey:v.string(),expectedFile:v.string(),recordVersion:v.number()},
  handler:async(ctx,args)=>{
    await requireOwner(ctx);
    const rec=await findRecord(ctx,args.recordKey);
    if (!rec || rec.value.archived || rec.version!==args.recordVersion) throw Error('The PDP changed. Reload the library.');
    const available=sources(rec,args.device),source=available.find(s=>s.fileKey===args.fileKey);
    if (!source || !await baseline(ctx,rec.key,args.device,source.fileKey,source.page)) throw Error('Verify this PDF’s transcription first.');
    const prev=await targetRow(ctx,rec.key,args.device),primary=rec.value.references?.[args.device]?.fileKey || '';
    const now=Date.now();
    let current=dailyFile(prev,primary,now);
    if(available.some(s=>s.variant)){
      const checked=await resultFor(ctx,rec,args.device,undefined,false);
      if(source.variant!==checked.apr?.display || prev?.scheduled)throw Error('The current APR display and any scheduled offer determine the daily PDF.');
      current=checked.dailyFile;
    }
    if (current!==args.expectedFile) throw Error('The daily reference changed. Reload this check.');
    if(prev?.scheduled && prev.scheduled.effectiveAt>now && prev.scheduled.fileKey===source.fileKey)throw Error('This PDF has a future effective date.');
    if (prev) await ctx.db.patch(prev._id,{fileKey:source.fileKey,...(prev.scheduled && prev.scheduled.effectiveAt<=now?{scheduled:undefined}:{})});
    else await ctx.db.insert('pdpCopyTargets',{recordKey:rec.key,device:args.device,fileKey:source.fileKey});
  }
});

async function resultFor(ctx:QueryCtx, rec:Doc<'pdpApprovals'>, d:Device, reference?:string, detail=true, proposed?:string[]) {
  const target=await targetRow(ctx,rec.key,d),now=Date.now(),scheduled=target?.scheduled??null;
  const configured=dailyFile(target,rec.value.references?.[d]?.fileKey??'',now),available=sources(rec,d);
  const live=await observationFor(ctx,rec.key,d);
  const outcome=live?.version===rec.version && live.liveUrl===rec.value.liveUrl?live.outcome:null;
  const display=outcome && 'bullets' in outcome?liveAprDisplay(outcome.bullets,outcome.aprSummary):'unknown';
  const apr=aprReference(available,configured,!!scheduled,display,!!target);
  const active=apr?.fileKey??configured;
  const fileKey=reference ?? active, source=available.find(s=>s.fileKey===fileKey);
  const base=source ? await baseline(ctx,rec.key,d,source.fileKey,source.page) : null;
  const latest=proposed ? {version:rec.version,liveUrl:rec.value.liveUrl,checkedAt:now,run:null,outcome:{bullets:proposed}} : live;
  const meta={fileKey,dailyFile:active,apr,scheduled,page:source?.page ?? null,reviewed:!!base,checkedAt:latest?.checkedAt ?? null,
    stale:!!latest && Date.now()-latest.checkedAt>staleAfter, run:latest?.run ?? null};
  const needsLaunchScan=scheduled && fileKey===scheduled.fileKey && now>=scheduled.effectiveAt && latest && latest.checkedAt<scheduled.effectiveAt;
  const current=!needsLaunchScan && latest?.version===rec.version && latest.liveUrl===rec.value.liveUrl?latest:null;
  const observed=current && 'bullets' in current.outcome?current.outcome.bullets:null;
  const pdf=!current?{status:'pending'}:'error' in current.outcome?{status:'error',error:current.outcome.error}:
    !reference && apr && apr.status!=='selected'?{status:apr.status==='unknown'?'apr-unknown':'apr-reference'}:
    !source?{status:'no-source'}:!base?{status:'unverified'}:current.checkedAt<base.reviewedAt?{status:'pending'}:
    compareHighlights(base.bullets,current.outcome.bullets,detail);
  const feed=await campaignRow(ctx,rec.key);
  const activeTerms=feed?.terms.filter(t=>t.publishedAt<=now && (t.expiresAt===null || t.expiresAt>now))||[];
  const term=activeTerms.length===1?activeTerms[0]:null;
  const sourceStatus=!feed?'unmapped':feed.liveUrl!==rec.value.liveUrl || feed.recordName!==rec.value.name?'mapping-changed':
    now-feed.syncedAt>staleAfter?'feed-overdue':activeTerms.length>1?'ambiguous':!term?.bullets.length?'no-terms':null;
  const compared=sourceStatus?{status:sourceStatus}:!observed || current!.checkedAt<term!.publishedAt?{status:'pending'}:
    compareHighlights(term!.bullets,observed,detail);
  const campaign={...compared,syncedAt:feed?.syncedAt??null,sourceUrl:term?.sourceUrl??null,version:term?.version??null};
  let gateStatus=pdf.status;
  if(meta.stale)gateStatus='stale';
  else if(campaign.status==='mismatch' || campaign.status==='rates')gateStatus='issuer-mismatch';
  else if(proposed && apr && live && now-live.checkedAt>staleAfter)gateStatus='stale';
  else if(proposed && apr && (apr.status!=='selected' || fileKey!==active))gateStatus=apr.status==='unknown'?'apr-unknown':'apr-reference';
  else if(pdf.status!=='error' && pdf.status!=='pending'){
    if(campaign.status==='match' && pdf.status==='rates')gateStatus='match';
    else if(campaign.status==='match' && pdf.status==='no-source')gateStatus='issuer-only';
    else if(!['mismatch','apr-unknown','apr-reference'].includes(pdf.status) && ['feed-overdue','ambiguous','mapping-changed','pending','no-terms','unmapped'].includes(campaign.status))gateStatus='source-review';
  }
  return {...meta,...pdf,gateStatus,campaign};
}
export const review = query({args:{...target,reference:v.optional(v.string())},handler:async(ctx,args)=>{
  await requireOwner(ctx);
  const record=await findRecord(ctx,args.recordKey);
  if (!record) throw Error('PDP unavailable.');
  const report=await resultFor(ctx,record,args.device,args.reference);
  const latest=await ctx.db.query('pdpCopyProposals').withIndex('by_source',q=>q.eq('recordKey',record.key)
    .eq('device',args.device).eq('fileKey',report.fileKey)).order('desc').first();
  return {...report,latestProposal:latest?.requestId??null};
}});

const proposalId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const findProposal=(ctx:QueryCtx,id:string)=>ctx.db.query('pdpCopyProposals').withIndex('by_request',q=>q.eq('requestId',id)).unique();

export const saveProposal=mutation({args:{...target,fileKey:v.string(),requestId:v.string(),recordVersion:v.number(),
  bullets:v.array(v.string())},handler:async(ctx,args)=>{
  const owner=await requireOwner(ctx),rec=await findRecord(ctx,args.recordKey);
  if(!rec || rec.value.archived || rec.version!==args.recordVersion || !proposalId.test(args.requestId) ||
    (args.fileKey && !sources(rec,args.device).some(s=>s.fileKey===args.fileKey)))
    throw Error('The product or selected PDF changed. Reopen the check.');
  const bullets=checkedBullets(args.bullets),existing=await findProposal(ctx,args.requestId);
  if(existing){
    if(existing.recordKey!==rec.key || existing.device!==args.device || existing.fileKey!==args.fileKey ||
      existing.createdBy!==owner || JSON.stringify(existing.bullets)!==JSON.stringify(bullets))
      throw Error('This submission identifier is already in use.');
    return existing.requestId;
  }
  await ctx.db.insert('pdpCopyProposals',{recordKey:rec.key,device:args.device,fileKey:args.fileKey,requestId:args.requestId,
    recordName:rec.value.name,liveUrl:rec.value.liveUrl,bullets,createdAt:Date.now(),createdBy:owner});
  return args.requestId;
}});
export const readProposal=query({args:{...target,fileKey:v.string(),requestId:v.string()},handler:async(ctx,args)=>{
  await requireOwner(ctx);
  const rec=await findRecord(ctx,args.recordKey),proposal=proposalId.test(args.requestId)?await findProposal(ctx,args.requestId):null;
  if(!rec || !proposal || proposal.recordKey!==rec.key || proposal.device!==args.device || proposal.fileKey!==args.fileKey ||
    proposal.liveUrl!==rec.value.liveUrl || proposal.recordName!==rec.value.name)throw Error('Proposed copy unavailable for this product and reference.');
  return {createdAt:proposal.createdAt,...await resultFor(ctx,rec,args.device,args.fileKey,true,proposal.bullets)};
}});
export const overview = query({args:{cursor:v.union(v.string(),v.null())},handler:async(ctx,{cursor})=>{
  await requireOwner(ctx);
  const page=await ctx.db.query('pdpApprovals').paginate({cursor,numItems:12});
  const rows=[];
  for (const rec of page.page.filter(r=>!r.value.archived)) for (const d of ['desktop','mobile'] as const) {
    const report=await resultFor(ctx,rec,d,undefined,false);
    rows.push({key:rec.key,device:d,fileKey:report.fileKey,followsApr:!!report.apr,status:report.gateStatus,
      pdfStatus:report.status,campaignStatus:report.campaign.status,checkedAt:report.checkedAt});
  }
  return {rows,done:page.isDone,cursor:page.continueCursor};
}});

async function scanInventory(ctx:QueryCtx,paginationOpts:PaginationOptions,checkedSince?:number) {
  const page=await ctx.db.query('pdpApprovals').paginate(paginationOpts);
  const records=await Promise.all(page.page.filter(r=>!r.value.archived).map(async r=>{
    const item={key:r.key,version:r.version,liveUrl:publicPdpUrl(r.value.liveUrl)?r.value.liveUrl:''};
    if(checkedSince===undefined)return item;
    const observations=await Promise.all((['desktop','mobile'] as const).map(d=>observationFor(ctx,r.key,d)));
    return {...item,fresh:observations.every(o=>o?.version===r.version && o.liveUrl===r.value.liveUrl && o.checkedAt>=checkedSince)};
  }));
  return {done:page.isDone,cursor:page.continueCursor,records};
}

const scanCursor={cursor:v.union(v.string(),v.null()),checkedSince:v.optional(v.number())};
export const inventory = internalQuery({
  args:{paginationOpts:paginationOptsValidator,checkedSince:scanCursor.checkedSince},
  handler:(ctx,{paginationOpts,checkedSince})=>scanInventory(ctx,paginationOpts,checkedSince)
});

// A scheduled review on the owner's machine can recover a missed hosted scan.
export const ownerScanPage = query({args:scanCursor,handler:async(ctx,{cursor,checkedSince})=>{
  await requireOwner(ctx);
  return scanInventory(ctx,{cursor,numItems:30},checkedSince);
}});

const scanBatch={run:v.string(),items:v.array(observation)};
async function saveObservations(ctx:MutationCtx,{run,items}:{run:string,items:Infer<typeof observation>[]}) {
  if (!items.length || items.length>12) throw Error('Invalid scan batch size.');
  const counts:Record<string,number>={};
  for (const item of items) {
    const record=await findRecord(ctx,item.recordKey), now=Date.now();
    if (!record || record.value.archived || item.version!==record.version ||
        item.liveUrl!==(publicPdpUrl(record.value.liveUrl)?record.value.liveUrl:'')) {
      counts.pending=(counts.pending||0)+1; continue;
    }
    if (!Number.isSafeInteger(item.checkedAt) || item.checkedAt>now+60000 || now-item.checkedAt>3600000)
      throw Error('Scan timestamp is outside the allowed window.');
    if ('bullets' in item.outcome) {
      if (!publicPdpUrl(item.liveUrl)) throw Error('Unsupported production URL.');
      item.outcome.bullets=checkedBullets(item.outcome.bullets);
    }
    const existing=await ctx.db.query('pdpCopyObservations').withIndex('by_run_target',q=>q.eq('run',run)
      .eq('recordKey',item.recordKey).eq('device',item.device)).unique();
    if (!existing) await ctx.db.insert('pdpCopyObservations',{...item,liveUrl:record.value.liveUrl,run});
    const report=await resultFor(ctx,record,item.device,undefined,false);
    const status=report.gateStatus;
    counts[status]=(counts[status]||0)+1;
  }
  return counts;
}
export const recordBatch = internalMutation({args:scanBatch,handler:saveObservations});
export const ownerSubmit = mutation({args:scanBatch,handler:async(ctx,args)=>{
  await requireOwner(ctx);
  if(!/^local-[a-f0-9-]{36}$/.test(args.run))throw Error('Invalid local scan identifier.');
  return saveObservations(ctx,args);
}});

const issuer='https://token.actions.githubusercontent.com';
const audience='https://www.john-ta.com/tools/pdp-approvals/scan';
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
async function verifyJob(token:string) {
  const {payload}=await jwtVerify(token,keys,{issuer,audience,algorithms:['RS256'],requiredClaims:['exp','iat','nbf'],maxTokenAge:'10m'});
  const repo='johnta2000/johnta2000.github.io', branch='refs/heads/master';
  if (payload.repository_id!=='164240326' || payload.repository_owner_id!=='46404373' ||
      payload.repository!==repo || payload.ref!==branch ||
      payload.workflow_ref!==repo+'/.github/workflows/pdp-copy-check.yml@'+branch ||
      !['schedule','push','workflow_dispatch'].includes(String(payload.event_name)) ||
      !/^\d+$/.test(String(payload.run_id)) || !/^\d+$/.test(String(payload.run_attempt)))
    throw Error('Unauthorized scan job.');
  return String(payload.run_id)+'-'+String(payload.run_attempt);
}
// The worker can read public scan destinations and submit observations. Approved copy stays in the private library.
export const scanPage=action({args:{token:v.string(),...scanCursor},handler:async(ctx,args):Promise<any>=>{
  await verifyJob(args.token);
  return ctx.runQuery(funcs.inventory,{paginationOpts:{cursor:args.cursor,numItems:30},checkedSince:args.checkedSince});
}});
export const submit=action({args:{token:v.string(),items:v.array(observation)},handler:async(ctx,args):Promise<any>=>{
  const run=await verifyJob(args.token);
  return ctx.runMutation(funcs.recordBatch,{run,items:args.items});
}});
