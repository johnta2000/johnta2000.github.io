import { ConvexError, v } from "convex/values";
import { internalMutation, query } from "./_generated/server";

function approvedViewers() {
  return new Set((process.env.FACEBOOK_GROUP_VIEWERS ?? "")
    .split(",").map((email) => email.trim().toLowerCase()).filter(Boolean));
}

const group = v.object({
  name: v.string(),
  url: v.string(),
  member_count: v.union(v.number(), v.null()),
  displayed_count: v.union(v.string(), v.null()),
  status: v.string(),
  source: v.string(),
});

export const history = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const eligible = identity?.issuer === "https://clerk.john-ta.com" &&
      identity.emailVerified !== false &&
      approvedViewers().has(identity.email?.trim().toLowerCase() ?? "");
    if (!eligible) throw new ConvexError("Sign in with an approved email to see these counts.");

    const rows = await ctx.db.query("facebookGroupSnapshots").withIndex("by_date").collect();
    return rows.map(({ date, groups }) => ({ date, groups }));
  },
});

export const save = internalMutation({
  args: { date: v.string(), groups: v.array(group) },
  handler: async (ctx, snapshot) => {
    const expectedCount = snapshot.date < "2026-12-20" ? 9 : 12;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date) ||
        snapshot.groups.length !== expectedCount ||
        new Set(snapshot.groups.map((entry) => entry.url)).size !== expectedCount ||
        snapshot.groups.some((entry) => !/^https:\/\/www\.facebook\.com\/groups\/[a-z0-9]+\/$/.test(entry.url) ||
          (entry.member_count !== null && (!Number.isSafeInteger(entry.member_count) || entry.member_count < 0)))) {
      throw new ConvexError("Invalid Facebook group snapshot.");
    }
    const existing = await ctx.db.query("facebookGroupSnapshots")
      .withIndex("by_date", (index) => index.eq("date", snapshot.date)).unique();
    if (!existing) return await ctx.db.insert("facebookGroupSnapshots", snapshot);

    const previous = new Map(existing.groups.map((entry) => [entry.url, entry]));
    const groups = snapshot.groups.map((entry) => entry.displayed_count ? entry : (previous.get(entry.url) ?? entry));
    await ctx.db.patch(existing._id, { groups });
    return existing._id;
  },
});
