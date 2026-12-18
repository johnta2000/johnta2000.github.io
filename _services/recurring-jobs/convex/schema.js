import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { minutes } from "./diningFrequency.js";

export const job = v.object({
  id: v.string(), name: v.string(), schedule: v.string(),
  status: v.union(v.literal("ACTIVE"), v.literal("PAUSED")),
  localRun:v.optional(v.object({last:v.number(),good:v.number(),next:v.number(),result:v.string(),
    alert:v.optional(v.number()),count:v.number()})),
  ref:v.optional(v.string()), adjustable: v.optional(v.boolean()),
  thread: v.optional(v.string()),
  model: v.optional(v.string()),
  reasoningEffort: v.optional(v.string()),
});

export const usageCycle = v.object({
  startsAt: v.number(), endsAt: v.number(), checkedAt: v.number(), unpricedCalls: v.number(),
  rows: v.array(v.object({ id: v.string(), name: v.string(), runCount: v.number(), creditCents: v.number(),
    fresh:v.optional(v.number()), cached:v.optional(v.number()), output:v.optional(v.number()), lastAlert: v.optional(v.number()), incomplete: v.optional(v.boolean()) })),
});

export const diningOutcome = v.union(v.literal("available"), v.literal("unavailable"), v.literal("not_released"));
const diningTarget = v.object({
  date: v.string(), // A month (YYYY-MM) tracks the first verified release.
  attemptedAt: v.optional(v.number()),
  confirmedAt: v.optional(v.number()),
  outcome: v.optional(diningOutcome),
  slots: v.optional(v.array(v.string())), // Local dining times, YYYY-MM-DDTHH:mm.
});

export default defineSchema({
  requests: defineTable({
    jobId:v.string(), thread:v.string(), requestedAt:v.number(), state:v.string(),
    status:v.optional(v.string()), hours:v.optional(v.number()), model:v.optional(v.string()),
    effort:v.optional(v.string()), baseline:v.string()
  }).index("by_job", ["jobId"]),
  inventory: defineTable({ jobs: v.array(job), checkedAt: v.number(), usage: v.optional(usageCycle) }),
  diningWatches: defineTable({
    jobId: v.string(), restaurant: v.string(), restRef: v.string(), partySize: v.number(),
    preferredTime: v.optional(v.string()), targets: v.array(diningTarget),
    alertChannel: v.string(), alertUrl: v.string(), lastAlertAt: v.optional(v.number()),
    frequency: v.optional(v.object({ minutes, dailyHour: v.number(), revision: v.number(),
      requestedAt: v.number() })),
    releasePolicy: v.optional(v.object({ daysAhead: v.number(), sourceUrl: v.string() })),
  }).index("by_job", ["jobId"]),
});
