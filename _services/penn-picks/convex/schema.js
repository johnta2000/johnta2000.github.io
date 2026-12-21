import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const fields = {
  issue: v.union(v.literal("1"),v.literal("2")), room: v.string(), id: v.string(), token: v.string(),
  name: v.string(), picks: v.array(v.number()),
};

export default defineSchema({
  dives: defineTable(fields).index("by_room", ["issue", "room"]),
});
