import { query, mutation, internalQuery, internalMutation } from './_generated/server';
import { v } from 'convex/values';
import type { QueryCtx, MutationCtx } from './_generated/server';
import { authorized } from './cardPayments';
import { allocation, statementRow, statementView } from './statementTables';

const money = (n: number) => Number.isSafeInteger(n) && Math.abs(n) <= 100000000;
async function access(ctx: QueryCtx | MutationCtx, token: string, allowReplacement = false) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw Error('This statement link is unavailable.');
  const statement = await ctx.db.query('paymentStatements').withIndex('by_token', q => q.eq('token', token)).unique();
  if (!statement?.enabled || (statement.replacedBy && !allowReplacement)) throw Error('This statement link is unavailable.');
  return statement;
}
export const review = query({ args: { token: v.string() }, handler: async (ctx, { token }) => {
  const s = await access(ctx, token, true);
  if (s.replacedBy) return { replaced: true };
  const rows = await ctx.db.query('paymentStatementRows').withIndex('by_statement', q => q.eq('statementId', s._id)).collect();
  return { title: s.title, period: s.period, sourceType: s.sourceType || 'pdf', sourceName: s.sourceName || 'statement.pdf', dueDate: s.dueDate, balanceCents: s.balanceCents, view: { filter: s.view?.filter === 'auto' ? 'unassigned' : s.view?.filter ?? 'unassigned', search: s.view?.search ?? '' }, viewVersion: s.viewVersion ?? 0, rows: rows.sort((a,b) => a.order-b.order).map(({ statementId, _creationTime, ...r }) => r) };
} });
export const replacement = query({ args: { token: v.string() }, handler: async (ctx,{token}) => {
  const user = await authorized(ctx);
  const source = await access(ctx,token,true);
  if (source.owner !== user.workspaceOwner || !source.replacedBy) throw Error('This statement link is unavailable.');
  const target = await ctx.db.get(source.replacedBy);
  if (!target?.enabled || target.owner !== source.owner || target.replacedBy) throw Error('This statement link is unavailable.');
  return {token:target.token};
} });
export const replaceReview = internalMutation({ args: {
  sourceId: v.id('paymentStatements'),
  targetId: v.id('paymentStatements'),
  sourceVersions: v.array(v.object({id:v.id('paymentStatementRows'),version:v.number()})),
}, handler: async (ctx,{sourceId,targetId,sourceVersions}) => {
  const source = await ctx.db.get(sourceId);
  const target = await ctx.db.get(targetId);
  if (!source?.enabled || source.sourceType !== 'csv' || !target?.enabled || target.sourceType === 'csv' ||
      source.owner !== target.owner || target.replacedBy || (source.replacedBy && source.replacedBy !== targetId)) {
    throw Error('The reviews cannot be linked.');
  }
  const rows = await ctx.db.query('paymentStatementRows').withIndex('by_statement',q=>q.eq('statementId',sourceId)).collect();
  const versions = new Map(sourceVersions.map(row=>[row.id,row.version]));
  if (versions.size !== rows.length || rows.some(row=>versions.get(row._id)!==row.version)) {
    throw Error('The activity split changed. Check its assignments before linking the reviews.');
  }
  await ctx.db.patch(sourceId,{replacedBy:targetId});
} });
export const view = query({ args: { token: v.string() }, handler: async (ctx, { token }) => {
  const s = await access(ctx, token);
  return { view: { filter: s.view?.filter === 'auto' ? 'unassigned' : s.view?.filter ?? 'unassigned', search: s.view?.search ?? '' }, viewVersion: s.viewVersion ?? 0 };
} });
export const saveView = mutation({ args: { token: v.string(), expectedVersion: v.optional(v.number()), view: statementView }, handler: async (ctx, args) => {
  const s = await access(ctx, args.token), version = s.viewVersion ?? 0;
  if (args.view.search.length > 160) throw Error('Keep the shared search under 160 characters.');
  // View state follows the latest change. Charge allocations still reject stale writes.
  const view = { ...args.view };
  await ctx.db.patch(s._id, { view, viewVersion: version + 1 });
  return { view, viewVersion: version + 1 };
} });
export const save = mutation({ args: { token: v.string(), id: v.id('paymentStatementRows'), expectedVersion: v.number(), allocation: v.union(allocation, v.null()), ignored: v.optional(v.boolean()), note: v.string() }, handler: async (ctx, args) => {
  const s = await access(ctx, args.token), row = await ctx.db.get(args.id);
  if (!row || row.statementId !== s._id) throw Error('Charge not found.');
  if (!Number.isSafeInteger(args.expectedVersion) || row.version !== args.expectedVersion) throw Error('This charge changed on another device. Refresh and review it before saving again.');
  if (row.ignored && args.ignored === undefined) throw Error('This item is ignored. Restore it before editing.');
  if (args.note.length > 500) throw Error('Keep notes under 500 characters.');
  if (args.allocation) {
    const values = Object.values(args.allocation);
    if (values.some(n => !money(n) || (row.amountCents >= 0 ? n < 0 : n > 0)) || values.reduce((a,b) => a+b,0) !== row.amountCents) throw Error('The split must add up to the charge, with the same sign.');
  }
  await ctx.db.patch(row._id, { allocation: args.allocation ?? undefined, ignored: args.ignored ?? row.ignored, note: args.note.trim(), version: row.version+1, updatedAt: Date.now() });
  return { version: row.version+1 };
} });
export const file = internalQuery({ args: { token: v.string() }, handler: async (ctx,args) => (await access(ctx,args.token)).storageId });
export const source = internalQuery({ args: { token: v.string() }, handler: async (ctx, args) => { const s = await access(ctx, args.token); return { storageId: s.storageId, type: s.sourceType === 'csv' ? 'text/csv' : 'application/pdf', name: s.sourceName || 'statement.pdf' }; } });
export const list = query({ args: {}, handler: async ctx => {
  const user = await authorized(ctx);
  const statements = await ctx.db.query('paymentStatements').withIndex('by_owner', q => q.eq('owner',user.workspaceOwner)).collect();
  return statements.sort((a,b) => b.createdAt-a.createdAt).map(({ _id, title, period, token, enabled, replacedBy }) => ({ _id, title, period, token, enabled, replaced: !!replacedBy }));
} });
export const revoke = mutation({ args: { id: v.id('paymentStatements') }, handler: async (ctx,{id}) => {
  const user = await authorized(ctx), s = await ctx.db.get(id);
  if (!s || s.owner !== user.workspaceOwner) throw Error('Statement not found.');
  await ctx.db.patch(id,{enabled:false});
} });
// A confirmed prior split can exceed a net opening balance by an unallocated
// credit. Preserve that residual explicitly instead of guessing its owner.
export const setCarryover = mutation({ args: { id: v.id('paymentStatementRows'), expectedVersion: v.number(), allocation: v.union(allocation, v.null()), note: v.string() }, handler: async (ctx, args) => {
  const user = await authorized(ctx), row = await ctx.db.get(args.id);
  if (!row) throw Error('Charge not found.');
  const statement = await ctx.db.get(row.statementId);
  if (!statement || statement.owner !== user.workspaceOwner || !statement.enabled) throw Error('Statement not found.');
  if (row.kind !== 'opening') throw Error('Only an opening balance can carry a prior split.');
  if (!Number.isSafeInteger(args.expectedVersion) || row.version !== args.expectedVersion) throw Error('This charge changed on another device. Refresh and review it before saving again.');
  if (!args.note.trim() || args.note.length > 500) throw Error('Explain the prior split in 1–500 characters.');
  const values = Object.values(args.allocation || {});
  if (values.some(n => !money(n)) || !money(row.amountCents - values.reduce((a,b) => a+b,0))) throw Error('Invalid prior split.');
  await ctx.db.patch(args.id, { collectionAllocation: args.allocation ?? undefined, collectionNote: args.allocation ? args.note.trim() : undefined, version: row.version+1, updatedAt: Date.now() });
  return { version: row.version+1 };
} });
// Later payments belong to the review, with page 0 denoting activity outside its original CSV.
export const appendActivityPayment = internalMutation({ args:{
  statementId:v.id('paymentStatements'),
  date:v.string(),
  description:v.string(),
  amountCents:v.number(),
}, handler: async (ctx,{statementId,date,description,amountCents}) => {
  const statement = await ctx.db.get(statementId);
  if (!statement?.enabled || statement.replacedBy || statement.sourceType !== 'csv') throw Error('Active CSV review required.');
  const posted = new Date(date);
  const merchant = description.trim();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(posted.getTime()) ||
      posted.toISOString().slice(0,10)!==date || !merchant || merchant.length>1000 ||
      !money(amountCents) || amountCents>=0) throw Error('Invalid card payment.');
  const rows = await ctx.db.query('paymentStatementRows').withIndex('by_statement',q=>q.eq('statementId',statementId)).collect();
  const matching = rows.find(row=>row.kind==='payment' && row.date===date &&
    row.amountCents===amountCents && row.description===merchant);
  if (matching) return {id:matching._id,balanceCents:statement.balanceCents};
  const latestImportedDate = rows.filter(row=>row.page>0).reduce((latest,row)=>row.date>latest?row.date:latest,'');
  const balanceCents = statement.balanceCents+amountCents;
  if (date<=latestImportedDate || rows.length>=500 || !money(balanceCents) ||
      rows.reduce((sum,row)=>sum+row.amountCents,0)!==statement.balanceCents) {
    throw Error('Payment would conflict with the imported activity.');
  }
  const order = Math.max(-1,...rows.map(row=>row.order))+1;
  const id = await ctx.db.insert('paymentStatementRows',{
    statementId,date,description:merchant,amountCents,kind:'payment',page:0,order,note:'',
    version:0,updatedAt:Date.now(),
  });
  await ctx.db.patch(statementId,{balanceCents});
  return {id,balanceCents};
} });

// Imports run through the deployment's authenticated administrator API. No public import endpoint.
export const importStatement = internalMutation({ args: { token:v.string(), title:v.string(), period:v.string(), sourceType:v.optional(v.union(v.literal('pdf'),v.literal('csv'))), sourceName:v.optional(v.string()), dueDate:v.string(), balanceCents:v.number(), fingerprint:v.string(), storageId:v.id('_storage'), rows:v.array(v.object(statementRow)) }, handler: async (ctx,args) => {
  const owner = process.env.CARD_PAYMENTS_WORKSPACE_OWNER?.trim();
  if (!owner) throw Error('Payments workspace is not configured.');
  if (!/^[A-Za-z0-9_-]{43}$/.test(args.token) || !/^[a-f0-9]{64}$/.test(args.fingerprint)) throw Error('Invalid import identifier.');
  if (!args.title.trim() || args.title.length>100 || args.period.length>100 || (!(args.sourceType === 'csv' && args.dueDate === '') && !/^20\d{2}-\d{2}-\d{2}$/.test(args.dueDate))) throw Error('Invalid statement details.');
  if (args.sourceName !== undefined && (!args.sourceName.trim() || args.sourceName.length > 160 || /[\r\n\x00]/.test(args.sourceName))) throw Error('Invalid source filename.');
  if (!args.rows.length || args.rows.length>500 || !money(args.balanceCents) || args.rows.some(r => !money(r.amountCents) || !r.description.trim() || r.description.length>1000 || !Number.isSafeInteger(r.page) || r.page<1 || r.page>(args.sourceType === 'csv' ? 501 : 100) || !/^20\d{2}-\d{2}-\d{2}$/.test(r.date))) throw Error('Invalid transaction data.');
  if (args.rows.reduce((sum,r) => sum+r.amountCents,0) !== args.balanceCents) throw Error('Statement does not reconcile.');
  if (await ctx.db.query('paymentStatements').withIndex('by_fingerprint',q=>q.eq('fingerprint',args.fingerprint)).unique()) throw Error('This statement was already imported.');
  if (await ctx.db.query('paymentStatements').withIndex('by_token',q=>q.eq('token',args.token)).unique()) throw Error('Link already exists.');
  const file = await ctx.db.system.get(args.storageId);
  if (!file || file.contentType !== (args.sourceType === 'csv' ? 'text/csv' : 'application/pdf') || file.size>10000000) throw Error('The source file type does not match the import.');
  const {rows,...metadata}=args;
  const id=await ctx.db.insert('paymentStatements',{...metadata,owner,enabled:true,createdAt:Date.now()});
  for (const [order,row] of rows.entries()) await ctx.db.insert('paymentStatementRows',{...row,statementId:id,order,note:'',version:0,updatedAt:Date.now()});
  return id;
} });
export const prepareUpload = internalMutation({args:{},handler:async ctx=>ctx.storage.generateUploadUrl()});
export const discardUpload = internalMutation({args:{id:v.id('_storage')},handler:async(ctx,{id})=>ctx.storage.delete(id)});
export const existingImport = internalQuery({args:{fingerprint:v.string()},handler:async(ctx,{fingerprint})=>{
  const s=await ctx.db.query('paymentStatements').withIndex('by_fingerprint',q=>q.eq('fingerprint',fingerprint)).unique();
  return s?{id:s._id,token:s.token,enabled:s.enabled}:null;
}});
