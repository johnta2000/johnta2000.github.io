// This module has its own allowlist and three fixed keys. Clients can change
// individual task fields only. The original report is owner-published.
import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, query, mutation } from "./_generated/server";
import type { QueryCtx, MutationCtx } from "./_generated/server";

const key = { page: "seo27:page", ids: "seo27:ids", work: "seo27:work" } as const;
type Task = {done:boolean, owner:string, rev:number, by:string, at:number, completedBy:string, completedAt:number};
async function read(ctx:QueryCtx, id:string) {
  return ctx.db.query("privateResources").withIndex("by_key", q => q.eq("key", id)).unique();
}
async function put(ctx:MutationCtx, name:string, value:string, version:number) {
  const row = await read(ctx, name);
  if (row?.value === value) return row.version;
  if ((row?.version ?? 0) !== version) throw new ConvexError("STALE");
  const data = { value, version: version + 1 };
  if (row) await ctx.db.patch(row._id, data);
  else await ctx.db.insert("privateResources", {key:name, ...data});
  return data.version;
}
async function viewer(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  // This Clerk tenant verifies email at sign-in. Some signed token templates omit the flag.
  if (!identity?.subject || identity.issuer !== "https://clerk.john-ta.com" ||
      (identity.emailVerified !== true && identity.emailVerified !== undefined) ||
      !identity.email) throw new ConvexError("ACCESS_REQUIRED");
  const members: {id:string, email:string, name:string}[] = JSON.parse(process.env.SEO_PRIORITIES_MEMBERS || "[]");
  const member = members.find(m => m.email === identity.email!.trim().toLowerCase());
  if (!member) throw new ConvexError("ACCESS_REQUIRED");
  return {me: member.id, members: members.map(({id,name}) => ({id,name}))};
}
async function progress(ctx:QueryCtx) {
  const row = await read(ctx,key.work);
  return {version: row?.version ?? 0, tasks: JSON.parse(row?.value || "{}") as Record<string,Task>};
}
export const open = query({
  args: {},
  handler: async ctx => {
    const user = await viewer(ctx);
    const page = await read(ctx,key.page);
    if (!page) throw new ConvexError("UNAVAILABLE");
    return {...user, page:page.value, edition:page.version, ...await progress(ctx)};
  },
});
export const updates = query({
  args: {version:v.number()},
  handler: async (ctx,args) => {
    await viewer(ctx);
    const state = await progress(ctx);
    return state.version === args.version ? null : state;
  },
});
export const change = mutation({
  args: {id:v.string(), rev:v.number(), edit:v.union(v.object({done:v.boolean()}), v.object({owner:v.string()}))},
  handler: async (ctx, {id,rev,edit}) => {
    const user = await viewer(ctx);
    if (!/^[a-f0-9]{10}$/.test(id) || !JSON.parse((await read(ctx,key.ids))?.value || "[]").includes(id))
      throw new ConvexError("UNKNOWN_TASK");
    if ("owner" in edit && edit.owner !== "" && !user.members.some(m=>m.id===edit.owner))
      throw new ConvexError("UNKNOWN_OWNER");
    const state = await progress(ctx);
    const task = state.tasks[id] ?? {done:false, owner:"", rev:0, completedBy:"", completedAt:0};
    if ("done" in edit ? task.done === edit.done : task.owner === edit.owner)
      return {...state, conflict:false};
    if (task.rev !== rev) return {...state, conflict:true};
    const now = Date.now();
    const completion = "done" in edit ? {completedBy: edit.done ? user.me : "", completedAt: edit.done ? now : 0} : {};
    state.tasks[id] = {...task,...edit,...completion,by:user.me,at:now,rev:rev+1};
    state.version = await put(ctx,key.work,JSON.stringify(state.tasks),state.version);
    return {...state,conflict:false};
  },
});
export const inspect = internalQuery({
  args: {},
  handler: async ctx => ({page:await read(ctx,key.page), ids:await read(ctx,key.ids), version:(await progress(ctx)).version}),
});
export const publish = internalMutation({
  args: {page:v.string(), ids:v.array(v.string()), expected:v.number()},
  handler: async (ctx,{page,ids,expected}) => {
    if (!ids.length || ids.some(id=>!/^[a-f0-9]{10}$/.test(id)) || new Set(ids).size!==ids.length)
      throw new ConvexError("BAD_IDS");
    if (Object.keys((await progress(ctx)).tasks).some(id=>!ids.includes(id)))
      throw new ConvexError("TASK_MIGRATION_REQUIRED");
    await put(ctx,key.ids,JSON.stringify(ids),(await read(ctx,key.ids))?.version ?? 0);
    return put(ctx,key.page,page,expected);
  },
});
