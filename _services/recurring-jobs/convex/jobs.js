import { queryGeneric as query, internalMutationGeneric as internalMutation } from "convex/server";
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
    return snapshot && { jobs: snapshot.jobs, checkedAt: snapshot.checkedAt, usage: snapshot.usage ?? null };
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
    if (!old) await ctx.db.insert("inventory", snapshot);
    else if (snapshot.checkedAt > old.checkedAt) await ctx.db.patch(old._id, snapshot);
  },
});
