import { mutationGeneric as mutation, internalQueryGeneric as internalQuery, queryGeneric as query, internalMutationGeneric as internalMutation } from "convex/server";
import { ConvexError, v } from "convex/values";
import { job, usageCycle } from "./schema.js";

const owners = new Set(["johnta2018@gmail.com", "john@affil.ai"]);

async function ownerSnapshot(ctx) {
  const user = await ctx.auth.getUserIdentity();
  // This Clerk issuer uses verified email sign-in and may omit email_verified.
  if (!user?.subject || user.issuer !== "https://clerk.john-ta.com" ||
      (user.emailVerified !== true && user.emailVerified !== undefined) ||
      !owners.has(user.email?.trim().toLowerCase())) {
    throw new ConvexError("Owner access required");
  }
  return ctx.db.query("inventory").unique();
}

export const list = query({
  args: {},
  handler: async ctx => {
    const snapshot = await ownerSnapshot(ctx);
    return snapshot && { requests: (await ctx.db.query("requests").collect()).map(r => ({...r, state:statusOf(r)})), jobs: snapshot.jobs, checkedAt: snapshot.checkedAt, usage: snapshot.usage ?? null };
  },
});

export const usage = query({
  args: {},
  handler: async ctx => (await ownerSnapshot(ctx))?.usage ?? null,
});

const nonnegativeInteger = value => Number.isSafeInteger(value) && value >= 0;

function validUsage(usage, checkedAt) {
  return [usage.startsAt, usage.endsAt, usage.unpricedCalls].every(nonnegativeInteger) &&
    usage.checkedAt === checkedAt && usage.endsAt - usage.startsAt === 7 * 86400000 &&
    new Set(usage.rows.map(row => row.id)).size === usage.rows.length &&
    usage.rows.every(row => /^[a-zA-Z0-9_-]{1,256}$/.test(row.id) &&
      row.name.trim() && row.name.length <= 512 &&
      nonnegativeInteger(row.runCount) && row.runCount > 0 && nonnegativeInteger(row.creditCents));
}

export const replace = internalMutation({
  args: { jobs: v.array(job), checkedAt: v.number(), usage: v.optional(usageCycle) },
  handler: async (ctx, snapshot) => {
    if (new Set(snapshot.jobs.map(j => j.id)).size !== snapshot.jobs.length ||
        snapshot.jobs.some(j => !/^[a-zA-Z0-9_-]{1,256}$/.test(j.id) ||
          !j.name.trim() || j.name.length > 512 || !j.schedule || j.schedule.length > 2048 ||
          (j.model !== undefined && !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(j.model)) ||
          (j.reasoningEffort !== undefined && !/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(j.reasoningEffort)) ||
          (j.thread !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(j.thread)))) {
      throw new Error("Invalid inventory");
    }
    if (snapshot.usage && !validUsage(snapshot.usage, snapshot.checkedAt)) throw new Error("Invalid usage");
    const old = await ctx.db.query("inventory").unique();
    if (!old || snapshot.checkedAt > old.checkedAt) {
      for (const r of await ctx.db.query("requests").collect()) {
        if (r.state !== "pending") continue;
        const j = snapshot.jobs.find(x => x.id === r.jobId);
        if (snapshot.checkedAt < r.requestedAt) continue;
        if (!j || j.thread !== r.thread || !compatible(j,r)) await ctx.db.patch(r._id,{state:"conflict"});
        else if (matches(j,r)) await ctx.db.patch(r._id,{state:"confirmed"});
        else if (statusOf(r) === "expired") await ctx.db.patch(r._id,{state:"expired"});
      }
    }
    if (!old) await ctx.db.insert("inventory", snapshot);
    else if (snapshot.checkedAt > old.checkedAt) await ctx.db.patch(old._id, snapshot);
  },
});

const statusOf = r => r.state === 'pending' && Date.now()-r.requestedAt > 1800000 ? 'expired' : r.state;
const fields = j => [j.status,j.schedule,j.model ?? null,j.reasoningEffort ?? null];
const target = (j,r) => [r.status ?? j.status, r.hours ? 'Every '+r.hours+' hours' : j.schedule,
  r.model ?? j.model ?? null, r.effort ?? j.reasoningEffort ?? null];
const matches = (j,r) => fields(j).every((x,i) => x === target(j,r)[i]);
function compatible(j,r) {
  const before = JSON.parse(r.baseline);
  const desired = [r.status, r.hours && 'Every '+r.hours+' hours', r.model, r.effort];
  return fields(j).every((x,i) => x === before[i] || x === desired[i]);
}

export const change = mutation({
  args:{ids:v.array(v.string()), checkedAt:v.number(), status:v.optional(v.string()),
    hours:v.optional(v.number()), model:v.optional(v.string()), effort:v.optional(v.string())},
  handler:async(ctx,{ids,checkedAt,...patch})=>{
    const snap=await ownerSnapshot(ctx);
    if (!snap || snap.checkedAt!==checkedAt) throw new ConvexError('Jobs changed. Refresh and review again.');
    if (!ids.length || ids.length>100 || new Set(ids).size!==ids.length || !Object.keys(patch).length ||
        ('hours' in patch && ![2,4,6,8,12,24].includes(patch.hours)) ||
        ('status' in patch && !['ACTIVE','PAUSED'].includes(patch.status)) ||
        ('model' in patch && !['gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-terra'].includes(patch.model)) ||
        ('effort' in patch && !['low','medium','high','xhigh','max','ultra'].includes(patch.effort)))
      throw new ConvexError('Unsupported job change.');
    let count=0;
    for (const jobId of ids) {
      const job=snap.jobs.find(j=>j.id===jobId);
      if (job?.localRun && (patch.model || patch.effort))
        throw new ConvexError('Mac reports run without a model.');
      if (!job?.thread || (patch.hours && !job.adjustable) ||
          ((patch.model || patch.effort) && snap.jobs.some(j=>j.id!==jobId && j.thread===job.thread)))
        throw new ConvexError('Use Codex for custom schedules and shared chat settings.');
      if (matches(job,patch)) continue;
      const prior=await ctx.db.query('requests').withIndex('by_job',q=>q.eq('jobId',jobId)).unique();
      if (prior && statusOf(prior)==='pending') throw new ConvexError('Wait for the pending change to finish.');
      const row={jobId,thread:job.thread,requestedAt:Date.now(),state:'pending',baseline:JSON.stringify(fields(job)),...patch};
      if (prior) await ctx.db.replace(prior._id,row);
      else await ctx.db.insert('requests',row);
      count++;
    }
    if (!count) throw new ConvexError('Selected jobs already have these settings.');
    return count;
  }
});
export const pending=internalQuery({args:{},handler:async ctx=>
  (await ctx.db.query('requests').collect()).filter(r=>statusOf(r)==='pending')});
