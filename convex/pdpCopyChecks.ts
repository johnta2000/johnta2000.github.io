import { anyApi, paginationOptsValidator } from 'convex/server';
import { v, type Infer } from 'convex/values';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { query, mutation, internalQuery, internalMutation, action } from './_generated/server';
import type { QueryCtx } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { requireOwner } from './pdpApprovals';
import { device, observation } from './pdpCopyTables';
import { checkedBullets, compareHighlights, staleAfter } from './lib/pdpCopy';

import { publicPdpUrl } from './lib/pdpUrl.mjs';

type Device = Infer<typeof device>;
const target = {recordKey:v.string(), device};
const funcs = anyApi.pdpCopyChecks;
const findRecord = (ctx:QueryCtx, key:string) =>
  ctx.db.query('pdpApprovals').withIndex('by_key', q=>q.eq('key',key)).unique();
const targetRow = (ctx:QueryCtx, key:string, d:Device) =>
  ctx.db.query('pdpCopyTargets').withIndex('by_target', q=>q.eq('recordKey',key).eq('device',d)).unique();
function sources(record:Doc<'pdpApprovals'>, d:Device) {
  const value=record.value, primary=value.references?.[d];
  return [primary, ...(value.supportingReferences || []).filter(r=>r.device===d && r.surface==='pdp').map(r=>r.reference)]
    .flatMap(ref=>ref?.fileKey ? [{fileKey:ref.fileKey,page:Number(ref.pdfPage || 1)}] : []);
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

export const selectDailyReference = mutation({
  args:{...target,fileKey:v.string(),expectedFile:v.string(),recordVersion:v.number()},
  handler:async(ctx,args)=>{
    await requireOwner(ctx);
    const rec=await findRecord(ctx,args.recordKey);
    if (!rec || rec.value.archived || rec.version!==args.recordVersion) throw Error('The PDP changed. Reload the library.');
    const source=sources(rec,args.device).find(s=>s.fileKey===args.fileKey);
    if (!source || !await baseline(ctx,rec.key,args.device,source.fileKey,source.page)) throw Error('Verify this PDF’s transcription first.');
    const prev=await targetRow(ctx,rec.key,args.device),primary=rec.value.references?.[args.device]?.fileKey || '';
    if ((prev?.fileKey ?? primary)!==args.expectedFile) throw Error('The daily reference changed. Reload this check.');
    if (prev) await ctx.db.patch(prev._id,{fileKey:source.fileKey});
    else await ctx.db.insert('pdpCopyTargets',{recordKey:rec.key,device:args.device,fileKey:source.fileKey});
  }
});

async function resultFor(ctx:QueryCtx, rec:Doc<'pdpApprovals'>, d:Device, reference?:string, detail=true) {
  const active=(await targetRow(ctx,rec.key,d))?.fileKey ?? rec.value.references?.[d]?.fileKey ?? '';
  const fileKey=reference ?? active, source=sources(rec,d).find(s=>s.fileKey===fileKey);
  const base=source ? await baseline(ctx,rec.key,d,source.fileKey,source.page) : null;
  const latest=await ctx.db.query('pdpCopyObservations').withIndex('by_target_time',q=>q.eq('recordKey',rec.key).eq('device',d)).order('desc').first();
  const meta={fileKey,dailyFile:active,page:source?.page ?? null,reviewed:!!base,checkedAt:latest?.checkedAt ?? null,
    stale:!!latest && Date.now()-latest.checkedAt>staleAfter, run:latest?.run ?? null};
  if (!latest || rec.version!==latest.version || latest.liveUrl!==rec.value.liveUrl) return {...meta,status:'pending'};
  if ('error' in latest.outcome) return {...meta,status:'error',error:latest.outcome.error};
  if (!source) return {...meta,status:'no-source'};
  if (!base) return {...meta,status:'unverified'};
  if (latest.checkedAt<base.reviewedAt) return {...meta,status:'pending'};
  return {...meta,...compareHighlights(base.bullets,latest.outcome.bullets,detail)};
}
export const review = query({args:{...target,reference:v.optional(v.string())},handler:async(ctx,args)=>{
  await requireOwner(ctx);
  const record=await findRecord(ctx,args.recordKey);
  if (!record) throw Error('PDP unavailable.');
  return resultFor(ctx,record,args.device,args.reference);
}});
export const overview = query({args:{cursor:v.union(v.string(),v.null())},handler:async(ctx,{cursor})=>{
  await requireOwner(ctx);
  const page=await ctx.db.query('pdpApprovals').paginate({cursor,numItems:12});
  const rows=[];
  for (const rec of page.page.filter(r=>!r.value.archived)) for (const d of ['desktop','mobile'] as const) {
    const report=await resultFor(ctx,rec,d,undefined,false);
    rows.push({key:rec.key,device:d,fileKey:report.fileKey,status:report.stale?'stale':report.status,
      checkedAt:report.checkedAt});
  }
  return {rows,done:page.isDone,cursor:page.continueCursor};
}});

export const inventory = internalQuery({args:{paginationOpts:paginationOptsValidator},handler:async(ctx,args)=>{
  const result=await ctx.db.query('pdpApprovals').paginate(args.paginationOpts);
  return {done:result.isDone,cursor:result.continueCursor,records:result.page.filter(r=>!r.value.archived)
    .map(r=>({key:r.key,version:r.version,liveUrl:publicPdpUrl(r.value.liveUrl)?r.value.liveUrl:''}))};
}});

export const recordBatch = internalMutation({args:{run:v.string(),items:v.array(observation)},handler:async(ctx,{run,items})=>{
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
    const status=report.stale?'stale':report.status;
    counts[status]=(counts[status]||0)+1;
  }
  return counts;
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
export const scanPage=action({args:{token:v.string(),cursor:v.union(v.string(),v.null())},handler:async(ctx,args):Promise<any>=>{
  await verifyJob(args.token);
  return ctx.runQuery(funcs.inventory,{paginationOpts:{cursor:args.cursor,numItems:30}});
}});
export const submit=action({args:{token:v.string(),items:v.array(observation)},handler:async(ctx,args):Promise<any>=>{
  const run=await verifyJob(args.token);
  return ctx.runMutation(funcs.recordBatch,{run,items:args.items});
}});
