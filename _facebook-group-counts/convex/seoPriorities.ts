// This module has its own allowlist and fixed keys. Clients can change
// individual task fields only. The original report is owner-published.
import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, query, mutation } from "./_generated/server";
import type { QueryCtx, MutationCtx } from "./_generated/server";

const key = { page: "seo27:page", ids: "seo27:ids", work: "seo27:work", articles: "seo27:articles" } as const;
// A review decision has no publishing side effects. "expire" marks a
// candidate for an editor to process in the CMS.
const decision = v.union(v.literal("open"),v.literal("later"),v.literal("skip"),v.literal("expire"));
type Task = {decision?:"open"|"later"|"skip"|"expire", decisionBy?:string, decisionAt?:number, done:boolean, owner:string, rev:number, by:string, at:number, completedBy:string, completedAt:number};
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
  // A task owner need not be a viewer. Keep assignment-only addresses out
  // of the login check and expose only stable IDs and names to the client.
  const extra: {id:string, name:string}[] = JSON.parse(process.env.SEO_PRIORITIES_ASSIGNEES || "[]");
  const roster = members.map(({id,name}) => ({id,name}));
  const assignees = [...roster, ...extra.map(({id,name}) => ({id,name}))];
  return {me: member.id, members: roster, assignees};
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
  args: {id:v.string(), rev:v.number(), edit:v.union(v.object({done:v.boolean()}), v.object({owner:v.string()}), v.object({decision}))},
  handler: async (ctx, {id,rev,edit}) => {
    const user = await viewer(ctx);
    if (!/^[a-f0-9]{10}$/.test(id) || !JSON.parse((await read(ctx,key.ids))?.value || "[]").includes(id))
      throw new ConvexError("UNKNOWN_TASK");
    if ("owner" in edit && edit.owner !== "" && !user.assignees.some(m=>m.id===edit.owner))
      throw new ConvexError("UNKNOWN_OWNER");
    if ("decision" in edit) {
      const articles: Record<string,boolean> = JSON.parse((await read(ctx,key.articles))?.value || "{}");
      if (!Object.hasOwn(articles,id)) throw new ConvexError("NOT_AN_ARTICLE");
      if (edit.decision === "expire" && articles[id]) throw new ConvexError("ALREADY_EXPIRED");
    }
    const state = await progress(ctx);
    const task: Task = state.tasks[id] ?? {done:false, owner:"", rev:0, completedBy:"", completedAt:0};
    const same = "decision" in edit ? (!task.done && (task.decision ?? "open") === edit.decision)
      : "done" in edit ? task.done === edit.done : task.owner === edit.owner;
    if (same)
      return {...state, conflict:false};
    if (task.rev !== rev) return {...state, conflict:true};
    const now = Date.now();
    const next: Task = {...task, by:user.me, at:now, rev:rev+1};
    if ("owner" in edit) {
      next.owner = edit.owner;
    } else {
      next.done = "done" in edit && edit.done;
      next.completedBy = next.done ? user.me : "";
      next.completedAt = next.done ? now : 0;
      next.decision = "decision" in edit ? edit.decision : "open";
      next.decisionBy = next.decision === "open" ? "" : user.me;
      next.decisionAt = next.decision === "open" ? 0 : now;
    }
    state.tasks[id] = next;
    state.version = await put(ctx,key.work,JSON.stringify(state.tasks),state.version);
    return {...state,conflict:false};
  },
});
export const inspect = internalQuery({
  args: {},
  handler: async ctx => ({page:await read(ctx,key.page), ids:await read(ctx,key.ids), articles:await read(ctx,key.articles), version:(await progress(ctx)).version}),
});
export const publish = internalMutation({
  args: {page:v.string(), ids:v.array(v.string()), articles:v.record(v.string(),v.boolean()), expected:v.number()},
  handler: async (ctx,{page,ids,articles,expected}) => {
    if (!ids.length || ids.some(id=>!/^[a-f0-9]{10}$/.test(id)) || new Set(ids).size!==ids.length)
      throw new ConvexError("BAD_IDS");
    if (Object.keys((await progress(ctx)).tasks).some(id=>!ids.includes(id)))
      throw new ConvexError("TASK_MIGRATION_REQUIRED");
    if (!Object.keys(articles).length || Object.keys(articles).some(id=>!ids.includes(id)))
      throw new ConvexError("BAD_ARTICLES");
    await put(ctx,key.articles,JSON.stringify(articles),(await read(ctx,key.articles))?.version ?? 0);
    await put(ctx,key.ids,JSON.stringify(ids),(await read(ctx,key.ids))?.version ?? 0);
    return put(ctx,key.page,page,expected);
  },
});
