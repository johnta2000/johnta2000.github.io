import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";

const asset = v.union(v.literal("metadata"), v.literal("designs"), v.literal("archive"),
  v.literal("whiteboard"), v.literal("rental"), v.literal("rates"));
const editable = v.union(v.literal("metadata"), v.literal("archive"));

async function authorize(ctx: QueryCtx, key: string) {
  const user = await ctx.auth.getUserIdentity();
  const allowed = (process.env.PRIVATE_TOOL_OWNERS || "").split(",");
  if (key === "whiteboard") allowed.push(...(process.env.WAR_ROOM_REFERENCE_VIEWERS || "").split(","));
  const email = user?.email?.trim().toLowerCase();
  if (!user?.subject || user.issuer !== "https://clerk.john-ta.com" ||
      (user.emailVerified !== true && user.emailVerified !== undefined) ||
      !email || !allowed.some(item => item.trim().toLowerCase() === email)) {
    throw new ConvexError("ACCESS_REQUIRED");
  }
}

async function read(ctx: QueryCtx, key: string) {
  return ctx.db.query("privateResources").withIndex("by_key", q => q.eq("key", key)).unique();
}

async function store(ctx: MutationCtx, key: string, value: string, expectedVersion: number) {
  const current = await read(ctx, key);
  if (current?.value === value) return current.version;
  if ((current?.version ?? 0) !== expectedVersion) throw new ConvexError("VERSION_CONFLICT");
  const version = expectedVersion + 1;
  if (current) await ctx.db.patch(current._id, { value, version });
  else await ctx.db.insert("privateResources", { key, value, version });
  return version;
}

// Keep the watchdog's timestamp outside the resource keys accepted by clients.
const freshnessKey = "health:rates";

// Executable page content and monitor data are written only by the local publisher.
export const publish = internalMutation({
  args: { key: asset, value: v.string(), expectedVersion: v.number(), lastSuccessMs: v.optional(v.number()) },
  handler: async (ctx, { key, value, expectedVersion, lastSuccessMs }) => {
    if (key === "rates") {
      if (!Number.isFinite(lastSuccessMs)) throw new ConvexError("INVALID_TIMESTAMP");
      const current = await read(ctx, freshnessKey);
      await store(ctx, freshnessKey, String(lastSuccessMs), current?.version ?? 0);
    }
    return store(ctx, key, value, expectedVersion);
  },
});

export const hertzHealthy = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const row = await read(ctx, freshnessKey);
    const ageMs = Date.now() - Number(row?.value);
    return Number.isFinite(ageMs) && ageMs >= -60_000 && ageMs <= 36 * 3_600_000;
  },
});
export const inspect = internalQuery({
  args: { key: asset },
  handler: (ctx, { key }) => read(ctx, key),
});
export const resource = query({
  args: { key: asset, version: v.optional(v.number()) },
  handler: async (ctx, { key, version }) => {
    await authorize(ctx, key);
    const row = await read(ctx, key);
    if (!row) throw new ConvexError("RESOURCE_MISSING");
    return { version: row.version, value: row.version === version ? null : row.value };
  },
});

export const loadDraft = query({
  args: { key: editable },
  handler: async (ctx, { key }) => {
    await authorize(ctx, key);
    const row = await read(ctx, "draft:" + key);
    return { value: row?.value ?? "", version: row?.version ?? 0 };
  },
});
export const saveDraft = mutation({
  args: { key: editable, value: v.string(), expectedVersion: v.number() },
  handler: async (ctx, { key, value, expectedVersion }) => {
    await authorize(ctx, key);
    if (value.length > 450000) throw new ConvexError("DRAFT_TOO_LARGE");
    return store(ctx, "draft:" + key, value, expectedVersion);
  },
});
