import { internalQuery, mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { v, type Infer } from "convex/values";
import { packingState } from "./packingTables";

const OWNER_EMAIL = "johnta2018@gmail.com";
const ISSUER = "https://clerk.john-ta.com";

export async function requirePackingOwner(ctx: { auth: QueryCtx["auth"] }) {
  const user = await ctx.auth.getUserIdentity();
  // This Clerk instance verifies email through its email-code flow. Its signed
  // tokens may omit email_verified; explicit false or a different issuer fails.
  if (!user || user.issuer !== ISSUER || user.email?.trim().toLowerCase() !== OWNER_EMAIL ||
      (user.emailVerified !== true && user.emailVerified !== undefined)) {
    throw Error("This account is not authorized for packing.");
  }
  return OWNER_EMAIL;
}

function validateState(state: Infer<typeof packingState>) {
  if (state.trips.length > 100) throw Error("Keep up to 100 trips in your checklist.");
  const ids = new Set<string>();
  let itemCount = 0;
  function id(value: string) {
    if (!value || value.length > 100 || ids.has(value)) throw Error("Checklist IDs must be unique and valid.");
    ids.add(value);
  }
  function text(value: string, max: number) {
    if (!value.trim() || value.length > max) throw Error("Checklist text is empty or too long.");
  }
  function sections(values: typeof state.template) {
    if (values.length > 20) throw Error("Keep up to 20 sections in a checklist.");
    for (const section of values) {
      id(section.id); text(section.name, 100);
      if (section.items.length > 200) throw Error("Keep up to 200 items in a section.");
      for (const item of section.items) { id(item.id); text(item.label, 150); itemCount++; }
    }
  }
  sections(state.template);
  for (const trip of state.trips) { id(trip.id); text(trip.name, 100); sections(trip.sections); }
  if (itemCount > 10000) throw Error("Your packing lists have too many items.");
  if (state.activeId !== null && state.activeId !== "default" && !state.trips.some(trip => trip.id === state.activeId)) throw Error("Choose an existing trip.");
}

export const verify = query({ args: {}, handler: async ctx => {
  const email = await requirePackingOwner(ctx);
  return { email };
} });

function workspace(ctx: QueryCtx, owner: string) {
  return ctx.db.query("packingWorkspaces").withIndex("by_owner", q => q.eq("owner", owner)).unique();
}

function tripShare(ctx: QueryCtx, owner: string, tripId: string) {
  return ctx.db.query("packingShares").withIndex("by_owner_trip", q => q.eq("owner", owner).eq("tripId", tripId)).unique();
}

export const read = query({ args: {}, handler: async ctx => {
  const owner = await requirePackingOwner(ctx);
  const record = await workspace(ctx, owner);
  const shares = await ctx.db.query("packingShares").withIndex("by_owner_trip", q => q.eq("owner", owner)).collect();
  return { state: record?.state ?? null, version: record?.version ?? 0, sharedTripIds: shares.map(link => link.tripId) };
} });

export const save = mutation({
  args: { state: packingState, expectedVersion: v.number() },
  handler: async (ctx, args) => {
    const owner = await requirePackingOwner(ctx);
    if (!Number.isSafeInteger(args.expectedVersion) || args.expectedVersion < 0) throw Error("Invalid checklist version.");
    validateState(args.state);
    const record = await workspace(ctx, owner);
    if ((record?.version ?? 0) !== args.expectedVersion) throw Error("Your checklist changed on another device. Reload to review the saved version.");
    const version = args.expectedVersion + 1;
    const values = { state: args.state, version, updatedAt: Date.now() };
    if (record) {
      const kept = new Set(args.state.trips.map(trip => trip.id));
      for (const trip of record.state.trips) {
        if (kept.has(trip.id)) continue;
        const link = await tripShare(ctx, owner, trip.id);
        if (link) await ctx.db.delete(link._id);
      }
      await ctx.db.patch(record._id, values);
    } else await ctx.db.insert("packingWorkspaces", { owner, ...values });
    return { version };
  },
});

const validToken = (token: string) => /^[a-f0-9]{64}$/.test(token);

export const getShare = query({
  args: { tripId: v.string() },
  handler: async (ctx, { tripId }) => {
    const owner = await requirePackingOwner(ctx);
    return (await tripShare(ctx, owner, tripId))?.token ?? null;
  },
});

export const createShare = mutation({
  args: { tripId: v.string(), token: v.string(), expectedVersion: v.number() },
  handler: async (ctx, { tripId, token, expectedVersion }) => {
    const owner = await requirePackingOwner(ctx);
    const record = await workspace(ctx, owner);
    if (!record || record.version !== expectedVersion) throw Error("Your checklist changed on another device.");
    if (tripId === "default" || !record.state.trips.some(trip => trip.id === tripId)) throw Error("Trip not found.");
    const existing = await tripShare(ctx, owner, tripId);
    if (existing) return existing.token;
    if (!validToken(token) || await ctx.db.query("packingShares").withIndex("by_token", q => q.eq("token", token)).unique()) {
      throw Error("Invalid share link.");
    }
    await ctx.db.insert("packingShares", { owner, tripId, token });
    return token;
  },
});

export const revokeShare = mutation({
  args: { tripId: v.string(), token: v.string() },
  handler: async (ctx, { tripId, token }) => {
    const owner = await requirePackingOwner(ctx);
    const link = await tripShare(ctx, owner, tripId);
    if (link && link.token !== token) throw Error("Sharing changed on another device.");
    if (link) await ctx.db.delete(link._id);
    return null;
  },
});

// The public HTTP endpoint can only resolve a link to this projection.
export const sharedTrip = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (!validToken(token)) return null;
    const link = await ctx.db.query("packingShares").withIndex("by_token", q => q.eq("token", token)).unique();
    if (!link || link.owner !== OWNER_EMAIL) return null;
    const record = await workspace(ctx, link.owner);
    const trip = record?.state.trips.find(trip => trip.id === link.tripId);
    if (!trip) return null;
    return {
      name: trip.name,
      sections: trip.sections.map(section => ({
        name: section.name,
        items: section.items.map(({ label, packed }) => ({ label, packed })),
      })),
    };
  },
});
