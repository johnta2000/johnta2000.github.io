import { defineTable } from "convex/server";
import { v } from "convex/values";

const item = v.object({ id: v.string(), label: v.string(), packed: v.boolean() });
const section = v.object({ id: v.string(), name: v.string(), items: v.array(item) });
export const packingState = v.object({
  version: v.literal(1),
  template: v.array(section),
  trips: v.array(v.object({ id: v.string(), name: v.string(), sections: v.array(section) })),
  activeId: v.union(v.string(), v.null()),
});

export const packingTables = {
  // Links live outside the editable state so a stale save cannot restore access.
  packingShares: defineTable({
    owner: v.string(),
    tripId: v.string(),
    token: v.string(),
    editable: v.optional(v.boolean()),
  }).index("by_owner_trip", ["owner", "tripId"]).index("by_token", ["token"]),
  packingWorkspaces: defineTable({
    owner: v.string(),
    state: packingState,
    version: v.number(),
    updatedAt: v.number(),
  }).index("by_owner", ["owner"]),
};
