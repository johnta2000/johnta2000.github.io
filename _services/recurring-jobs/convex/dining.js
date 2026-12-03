import { queryGeneric as query, internalMutationGeneric as internalMutation } from "convex/server";
import { ConvexError, v } from "convex/values";
import { diningOutcome } from "./schema.js";

async function canView(ctx) {
  const user = await ctx.auth.getUserIdentity();
  if (user?.issuer !== "https://clerk.john-ta.com" || !user.subject || !user.email) return false;
  // The site's verified-email Clerk issuer can omit this claim on its Convex template.
  if (user.emailVerified !== true && user.emailVerified !== undefined) return false;
  const allowed = (process.env.DINING_VIEWER_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(user.email.trim().toLowerCase());
}

export const verify = query({ args: {}, handler: canView });

export const dashboard = query({
  args: {},
  handler: async ctx => {
    if (!await canView(ctx)) throw new ConvexError("DINING_ACCESS_REQUIRED");
    const [watches, inventory] = await Promise.all([
      ctx.db.query("diningWatches").collect(),
      ctx.db.query("inventory").unique(),
    ]);
    return {
      scheduleSyncedAt: inventory?.checkedAt ?? null,
      watches: watches.map(watch => {
        const job = inventory?.jobs.find(entry => entry.id === watch.jobId);
        return {
          id: watch._id, restaurant: watch.restaurant, restRef: watch.restRef,
          partySize: watch.partySize, preferredTime: watch.preferredTime ?? null,
          targets: watch.targets, schedule: job?.schedule ?? null, status: job?.status ?? null,
          alertChannel: watch.alertChannel, alertUrl: watch.alertUrl, lastAlertAt: watch.lastAlertAt ?? null,
        };
      }),
    };
  },
});

function validSlot(value, date) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  const day = value.slice(0, 10);
  const parsed = new Date(day + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(day + "T") &&
    (day === date || day.slice(0, 7) === date);
}

export const record = internalMutation({
  args: {
    jobId: v.string(), checkedAt: v.number(), alerted: v.optional(v.boolean()),
    results: v.array(v.object({
      date: v.string(), outcome: v.union(diningOutcome, v.literal("inconclusive")),
      slots: v.optional(v.array(v.string())),
    })),
  },
  handler: async (ctx, { jobId, checkedAt, results, alerted }) => {
    const watch = await ctx.db.query("diningWatches").withIndex("by_job", q => q.eq("jobId", jobId)).unique();
    if (!watch || !Number.isSafeInteger(checkedAt) || checkedAt <= 0 || checkedAt > Date.now() + 60000 ||
        !results.length || results.length > watch.targets.length ||
        new Set(results.map(r => r.date)).size !== results.length ||
        (alerted && !results.some(result => result.outcome === "available"))) throw new ConvexError("Invalid dining report");
    for (const { date, outcome, slots = [] } of results) {
      if (!watch.targets.some(target => target.date === date) || slots.length > 100 ||
          (outcome === "available") !== (slots.length > 0) || slots.some(slot => !validSlot(slot, date))) {
        throw new ConvexError("Invalid dining result");
      }
    }
    const targets = watch.targets.map(target => {
      const result = results.find(r => r.date === target.date);
      if (!result) return target;
      const updated = { ...target, attemptedAt: Math.max(target.attemptedAt ?? 0, checkedAt) };
      // A month watch records a milestone. A later sold-out day cannot undo its release.
      const month = target.date.length === 7;
      if (month && target.outcome === "available") return updated;
      if (result.outcome === "inconclusive") return updated;
      if (checkedAt <= (target.confirmedAt ?? 0) && !(month && result.outcome === "available")) return updated;
      return { ...updated, confirmedAt: checkedAt, outcome: result.outcome, slots: [...new Set(result.slots ?? [])].sort() };
    });
    const change = { targets };
    if (alerted) change.lastAlertAt = Math.max(watch.lastAlertAt ?? 0, checkedAt);
    await ctx.db.patch(watch._id, change);
  },
});
