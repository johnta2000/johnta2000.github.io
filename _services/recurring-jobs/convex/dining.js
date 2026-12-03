import { queryGeneric as query, mutationGeneric as mutation, internalQueryGeneric as internalQuery, internalMutationGeneric as internalMutation } from "convex/server";
import { ConvexError, v } from "convex/values";
import { diningOutcome } from "./schema.js";
import { cadence, minutes, matches } from "./diningFrequency.js";

async function canView(ctx) {
  const user = await ctx.auth.getUserIdentity();
  if (user?.issuer !== "https://clerk.john-ta.com" || !user.subject || !user.email) return false;
  // The site's verified-email Clerk issuer can omit this claim on its Convex template.
  if (user.emailVerified !== true && user.emailVerified !== undefined) return false;
  const allowed = (process.env.DINING_VIEWER_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(user.email.trim().toLowerCase());
}

export const verify = query({ args: {}, handler: canView });

function hasUpcomingDinner(watch) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Los_Angeles" }).format(Date.now());
  return watch?.targets.some(target => target.date.length === 10 && target.date >= today);
}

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
        const current = cadence(job?.schedule);
        return {
          id: watch._id, restaurant: watch.restaurant, restRef: watch.restRef,
          partySize: watch.partySize, preferredTime: watch.preferredTime ?? null,
          targets: watch.targets, schedule: job?.schedule ?? null, status: job?.status ?? null,
          currentMinutes: current.minutes, dailyHour: watch.frequency?.dailyHour ?? current.dailyHour,
          scheduleRevision: watch.frequency?.revision ?? 0,
          releasePolicy: watch.releasePolicy ?? null,
          requestedMinutes: watch.frequency && (!matches(watch.frequency, current) ||
            (inventory?.checkedAt ?? 0) < watch.frequency.requestedAt) ? watch.frequency.minutes : null,
          alertChannel: watch.alertChannel, alertUrl: watch.alertUrl, lastAlertAt: watch.lastAlertAt ?? null,
        };
      }),
    };
  },
});

export const setReleasePolicy = internalMutation({
  args: { jobId: v.string(), daysAhead: v.number(), sourceUrl: v.string() },
  handler: async (ctx, { jobId, daysAhead, sourceUrl }) => {
    const watch = await ctx.db.query("diningWatches").withIndex("by_job", q => q.eq("jobId", jobId)).unique();
    if (!watch || !Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > 366 ||
        new URL(sourceUrl).protocol !== "https:") throw new ConvexError("Invalid release policy");
    await ctx.db.patch(watch._id, { releasePolicy: { daysAhead, sourceUrl } });
  },
});

export const setFrequency = mutation({
  args: { id: v.id("diningWatches"), minutes, revision: v.number() },
  handler: async (ctx, args) => {
    if (!await canView(ctx)) throw new ConvexError("DINING_ACCESS_REQUIRED");
    const watch = await ctx.db.get(args.id);
    const inventory = await ctx.db.query("inventory").unique();
    const job = inventory?.jobs.find(entry => entry.id === watch?.jobId);
    const current = cadence(job?.schedule);
    const dailyHour = watch?.frequency?.dailyHour ?? current.dailyHour;
    if (!hasUpcomingDinner(watch) || !job || current.minutes === null || dailyHour === null) throw new ConvexError("SCHEDULE_UNAVAILABLE");
    const previous = watch.frequency;
    if (previous?.minutes === args.minutes || (!previous && matches({ minutes: args.minutes, dailyHour }, current))) return;
    if (args.revision !== (previous?.revision ?? 0)) throw new ConvexError("SCHEDULE_CHANGED");
    await ctx.db.patch(args.id, { frequency: { minutes: args.minutes, dailyHour,
      requestedAt: Date.now(), revision: args.revision + 1 } });
  },
});

// The local scheduler receives typed choices only. The site cannot supply a
// thread, prompt, command, expiration, or target automation identifier.
export const scheduleSettings = internalQuery({
  args: {},
  handler: async ctx => {
    const inventory = await ctx.db.query("inventory").unique();
    const watches = await ctx.db.query("diningWatches").collect();
    return watches.filter(watch => watch.frequency && hasUpcomingDinner(watch) &&
      inventory?.jobs.some(job => job.id === watch.jobId)).map(({ jobId, frequency }) => {
      const current = cadence(inventory?.jobs.find(job => job.id === jobId)?.schedule);
      return { jobId, minutes: frequency.minutes, dailyHour: frequency.dailyHour, revision: frequency.revision,
        needsSync: !matches(frequency, current) || inventory.checkedAt < frequency.requestedAt };
    });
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
