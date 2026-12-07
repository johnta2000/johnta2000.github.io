import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  facebookGroupSnapshots: defineTable({
    date: v.string(),
    groups: v.array(v.object({
      name: v.string(),
      url: v.string(),
      member_count: v.union(v.number(), v.null()),
      displayed_count: v.union(v.string(), v.null()),
      status: v.string(),
      source: v.string(),
    })),
  }).index("by_date", ["date"]),
});
