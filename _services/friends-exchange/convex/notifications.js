import {
  internalMutationGeneric as internalMutation,
  internalActionGeneric as internalAction,
  makeFunctionReference,
} from "convex/server";
import { ConvexError, v } from "convex/values";

const ref = (name) => makeFunctionReference("notifications:" + name);
const hour = 3600000;
const base = "https://www.john-ta.com/tradeington/#";
const privateTemplate = "cmy3ji46k1bzb0kvhgdotbggc";
const mailingList = "cmy3jhric13zs0kws9y6tcjjr";
const workflow = "cmy3ji04o1bz50kvh2455x1ji";
const active = (p) => p?.state === "active" && p.subject && p.email;
const defaults = { deals: "off", replies: true, transactions: true, expirations: true };
export const preferencesFor = (p) => p.notifications ?? defaults;

function pacific(now) {
  const timeZone = "America/Los_Angeles";
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(now);
  const h = Number(new Intl.DateTimeFormat("en-US", {
    timeZone, hour: "2-digit", hourCycle: "h23",
  }).format(now));
  return { date, h };
}
const plusDays = (date, days) =>
  new Date(Date.parse(date) + days * 24 * hour).toISOString().slice(0, 10);
const available = (post, date) => post && !post.plan && post.state === "Open" &&
  (!post.expires || post.expires >= date);
const other = (p, id) => p.person !== id && p.creator !== id;

// Write the job in the same transaction as the board change. Keep content, proof,
// and email addresses out of the queue. Resolve them only when needed for delivery.
async function enqueue(ctx, person, kind, id, fields = {}, delay = 0) {
  const key = [kind, person, id].join("/");
  const prior = await ctx.db.query("notificationJobs").withIndex("key", (q) => q.eq("key", key)).unique();
  if (prior) return prior._id;
  const job = await ctx.db.insert("notificationJobs", {
    person, key, kind, ...fields, state: "pending", at: Date.now() + delay, attempts: 0,
  });
  await ctx.scheduler.runAfter(delay, ref("deliver"), { job });
  return job;
}

export async function syncSubscription(ctx, person) {
  const dealSubscription = await enqueue(ctx, person, "subscription", crypto.randomUUID());
  await ctx.db.patch(person, { dealSubscription });
}

export async function savePreferences(ctx, me, data) {
  const { deals, replies, transactions, expirations } = data ?? {};
  if (!["off", "instant", "weekly"].includes(deals) ||
      ![replies, transactions, expirations].every((value) => typeof value === "boolean"))
    throw new ConvexError("Choose a frequency and check your email preferences.");
  const current = preferencesFor(me);
  const failed = me.dealSubscription && (await ctx.db.get(me.dealSubscription))?.state === "failed";
  await ctx.db.patch(me._id, { notifications: { deals, replies, transactions, expirations } });
  // Never re-subscribe someone on an ordinary save or a frequency change.
  if ((current.deals === "off") !== (deals === "off") || failed)
    await syncSubscription(ctx, me._id);
  return me._id;
}

const recipient = (r) => ["Pending", "Withdrawn"].includes(r.status) ? r.buyer : r.seller;
export async function queueActivity(ctx, op, id) {
  if (op === "post") {
    const post = await ctx.db.get(id);
    let delay = 0;
    for (const p of await ctx.db.query("people").collect()) {
      if (active(p) && other(post, p._id) && preferencesFor(p).deals === "instant") {
        await enqueue(ctx, p._id, "instant", id, { post: id }, delay);
        delay += 500;
      }
    }
  } else if (op === "reply") {
    const { post } = await ctx.db.get(id);
    const p = await ctx.db.get((await ctx.db.get(post)).person);
    if (active(p) && preferencesFor(p).replies)
      await enqueue(ctx, p._id, "reply", id, { post });
  } else if (op === "receipt" || op === "resolveReceipt") {
    const receipt = await ctx.db.get(id);
    const p = await ctx.db.get(recipient(receipt));
    if (active(p) && preferencesFor(p).transactions)
      await enqueue(ctx, p._id, "transaction", id + "/" + receipt.status,
        { receipt: id, status: receipt.status });
  }
}

// Find the preceding Sunday's 6 pm boundary in Pacific time, including DST changes.
function sundayStart(sunday) {
  const utc = Date.parse(sunday) + 25 * hour;
  return pacific(utc).h === 18 ? utc : utc + hour;
}
function listingTitle(post) {
  const title = post.title.replace(/[<>{}\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim();
  // Don't turn a member's link or address into a second email call to action.
  return /(?:https?:|www\.|@)/i.test(title) || !title
    ? (post.type === "request" ? "A request on the board" : "An offer on the board")
    : title.replace(/\.(?=[a-z]{2,}\b)/gi, " ").slice(0, 100);
}
function summary(posts, person, date, today = date) {
  const start = sundayStart(plusDays(date, -7)), end = sundayStart(date);
  const visible = posts.filter((p) => !p.plan && !p.sample && other(p, person));
  const open = visible.filter((p) => available(p, today) && p._creationTime < end);
  const fresh = open.filter((p) => p._creationTime >= start);
  const older = open.filter((p) => p._creationTime < start);
  const sold = visible.filter((p) => p.state === "Sold" && p.soldAt >= start && p.soldAt < end);
  if (!fresh.length && !sold.length) return null;
  const list = (items, count) => items.slice(0, count).map(listingTitle).join(" · ") +
    (items.length > count ? " and " + (items.length - count) + " more" : "");
  return {
    heading: "This week in Tradeington City",
    description: fresh.length ? "New this week · " + list(fresh, 3) : "No new listings are still open.",
    details: [
      older.length ? "Still available · " + list(older, 2) : "",
      sold.length ? "Recently sold · " + list(sold, 2) : "",
    ].filter(Boolean).join("\n\n") || "Open the board to see prices and reply privately.",
    button: "Browse the board", link: base + "board",
  };
}

export const schedule = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { date, h } = pacific(Date.now());
    const sunday = new Date(date).getUTCDay() === 0 && h === 18;
    if (h < 9) return;
    const posts = await ctx.db.query("posts").order("desc").collect();
    const members = await ctx.db.query("people").collect();
    const deadline = plusDays(date, 2);
    let delay = 0;
    for (const p of members) {
      if (!active(p)) continue;
      const prefs = preferencesFor(p);
      if (sunday && prefs.deals === "weekly" && summary(posts, p._id, date)) {
        await enqueue(ctx, p._id, "weekly", date, { date }, delay);
        delay += 500;
      }
      if (!prefs.expirations) continue;
      for (const post of posts) {
        if (post.person !== p._id || post.expires !== deadline || !available(post, date)) continue;
        await enqueue(ctx, p._id, "expiration", post._id + "/" + deadline,
          { post: post._id, date: deadline }, delay);
        delay += 500;
      }
    }
  },
});

const personal = (heading, message, button, path) => ({
  transactionalId: privateTemplate, addToAudience: false,
  dataVariables: { heading, message, button, link: base + path },
});

function receiptUpdate(r) {
  const path = "receipt/" + r._id;
  switch (r.status) {
    case "Pending":
      return personal("A receipt needs your review",
        "Sign in to check the details and confirm or decline the receipt.", "Review receipt", path);
    case "Withdrawn":
      return personal("A receipt was withdrawn",
        "The seller withdrew a receipt they shared with you. You can disregard that request.",
        "View my receipts", "receipts");
    case "Confirmed":
      return personal("Your receipt was confirmed",
        "The buyer confirmed your receipt. You can view the record in My receipts.", "View receipt", path);
    case "Declined":
      return personal("Your receipt was declined",
        "The buyer declined this receipt. Check the details with them before recording another sale.",
        "View receipt", path);
  }
}

function newListing(post) {
  const request = post.type === "request";
  const price = request ? post.maxBudget : post.askingPrice;
  const details = [
    price && (request ? "Budget " : "Asking ") + price,
    !request && post.value && "Value " + post.value,
    post.expires && "Expires " + post.expires,
  ].filter(Boolean).join(" · ");
  return {
    heading: request ? "New request in Tradeington City" : "New offer in Tradeington City",
    description: listingTitle(post),
    details: details || "Open the listing to see the details and reply privately.",
    button: request ? "View request" : "View offer",
    link: base + "post/" + post._id,
  };
}

// Recheck membership, opt-outs, ownership and current state just before delivery.
async function payload(ctx, job, member, now) {
  if (!member?.email) return null;
  const prefs = preferencesFor(member);
  if (job.kind === "subscription") {
    if (member.dealSubscription !== job._id) return null;
    return { mailingLists: { [mailingList]: Boolean(active(member) && prefs.deals !== "off") } };
  }
  if (!active(member)) return null;
  const post = job.post && await ctx.db.get(job.post);
  const date = pacific(now).date;
  if (job.kind === "reply") {
    if (!prefs.replies || post?.person !== member._id || post.plan) return null;
    return personal("You have a private reply", "Sign in to read the reply to your listing.",
      "Read reply", "post/" + post._id);
  }
  if (job.kind === "transaction") {
    const r = await ctx.db.get(job.receipt);
    if (!prefs.transactions || !r || recipient(r) !== member._id || job.status !== r.status) return null;
    return receiptUpdate(r);
  }
  if (job.kind === "expiration") {
    if (!prefs.expirations || !available(post, date) || post.person !== member._id ||
        post.expires !== job.date || plusDays(date, 2) !== job.date) return null;
    return personal("Your listing expires in two days",
      "Your listing expires on " + job.date + ". You can extend the date or close it if you’re done.",
      "Review listing", "post/" + post._id);
  }
  if (prefs.deals !== job.kind || !member.dealSubscription ||
      !(await ctx.db.query("notificationService").unique())?.ready) return null;
  const subscription = await ctx.db.get(member.dealSubscription);
  if (subscription?.state === "pending") return "wait";
  if (subscription?.state !== "accepted") return null;
  let eventProperties;
  if (job.kind === "instant") {
    if (!available(post, date) || !other(post, member._id)) return null;
    eventProperties = newListing(post);
  } else {
    const posts = await ctx.db.query("posts").order("desc").collect();
    eventProperties = summary(posts, member._id, job.date, date);
  }
  if (!eventProperties) return null;
  // Omitting subscription flags here preserves opt-outs made through the email footer.
  return { eventName: "tradeingtonBoardUpdate", eventProperties };
}

const jobId = v.id("notificationJobs");
export const prepare = internalMutation({
  args: { job: jobId },
  handler: async (ctx, { job }) => {
    const row = await ctx.db.get(job);
    const now = Date.now();
    if (row?.state !== "pending" || row.at > now) return null;
    // A saved opt-in can predate configuration. Keep the latest consent change
    // for recovery, but never backfill old activity when the key is installed.
    if (!process.env.LOOPS_API_KEY) {
      if (row.kind !== "subscription") await ctx.db.patch(job, { state: "skipped" });
      return null;
    }
    const member = await ctx.db.get(row.person);
    const body = await payload(ctx, row, member, now);
    if (!body || (row.kind !== "subscription" && now - row._creationTime >= 12 * hour)) {
      await ctx.db.patch(job, { state: body ? "failed" : "skipped" });
      return null;
    }
    if (body === "wait") {
      await ctx.db.patch(job, { at: now + 30000 });
      await ctx.scheduler.runAfter(30000, ref("deliver"), { job });
      return null;
    }
    const attempt = row.attempts + 1;
    await ctx.db.patch(job, { attempts: attempt, at: now + 60000 });
    return { body: { ...body, email: member.email }, attempt, kind: row.kind };
  },
});

export const finish = internalMutation({
  args: { job: jobId, attempt: v.number(), code: v.number(), accepted: v.boolean() },
  handler: async (ctx, { job, attempt, code, accepted }) => {
    const row = await ctx.db.get(job);
    if (row?.state !== "pending" || row.attempts !== attempt) return;
    const retry = !accepted && attempt < 8 &&
      (!code || code === 408 || code === 429 || code >= 500);
    const delay = Math.min(30000 * 3 ** (attempt - 1), hour);
    await ctx.db.patch(job, {
      state: accepted ? "accepted" : retry ? "pending" : "failed",
      responseCode: code, at: Date.now() + (retry ? delay : 0),
    });
    if (retry) await ctx.scheduler.runAfter(delay, ref("deliver"), { job });
    if (row.kind === "subscription") {
      // If an opt-out raced a pending update, reconcile with the latest decision.
      const p = await ctx.db.get(row.person);
      if (p?.dealSubscription && p.dealSubscription !== row._id &&
          (await ctx.db.get(p.dealSubscription))?.state === "accepted")
        await syncSubscription(ctx, p._id);
    }
    if (!accepted && !retry) console.error("Tradeington email failed", row.kind, code);
  },
});

const api = "https://app.loops.so/api/v1/";
const auth = () => ({ Authorization: "Bearer " + process.env.LOOPS_API_KEY });
export const deliver = internalAction({
  args: { job: jobId },
  handler: async (ctx, { job }) => {
    const delivery = await ctx.runMutation(ref("prepare"), { job });
    if (!delivery) return;
    const { body, attempt, kind } = delivery;
    const contact = kind === "subscription";
    const endpoint = contact ? "contacts/update" : body.eventName ? "events/send" : "transactional";
    let accepted = false, code = 0;
    try {
      if (!process.env.LOOPS_API_KEY) throw Error("Missing email configuration");
      const response = await fetch(api + endpoint, {
        method: contact ? "PUT" : "POST",
        headers: {
          ...auth(), "Content-Type": "application/json",
          ...(contact ? {} : { "Idempotency-Key": "tradeington-" + job }),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      code = response.status;
      accepted = (!contact && code === 409) || (response.ok && (await response.json()).success === true);
    } catch {
      // The provider may have received the request. Retry with the original job ID.
      code = 0;
    }
    await ctx.runMutation(ref("finish"), { job, attempt, code, accepted });
  },
});

// Recover jobs if an action was interrupted between reservation and completion.
export const recover = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!process.env.LOOPS_API_KEY) return;
    const overdue = await ctx.db.query("notificationJobs")
      .withIndex("ready", (q) => q.eq("state", "pending").lte("at", Date.now() - 30000)).take(60);
    for (const [i, row] of overdue.entries())
      await ctx.scheduler.runAfter(i * 500, ref("deliver"), { job: row._id });
  },
});

// Loops accepts events for drafts without sending mail. Check the actual workflow
// so the preferences page can show whether deal delivery is available.
export const setReady = internalMutation({
  args: { ready: v.boolean() },
  handler: async (ctx, { ready }) => {
    const service = await ctx.db.query("notificationService").unique();
    if (!service) await ctx.db.insert("notificationService", { ready });
    else if (service.ready !== ready) await ctx.db.patch(service._id, { ready });
  },
});
export const checkWorkflow = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!process.env.LOOPS_API_KEY) {
      await ctx.runMutation(ref("setReady"), { ready: false });
      return { status: "Missing server key", ready: false };
    }
    const response = await fetch(api + "workflows/" + workflow, {
      headers: auth(), signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        // Some API keys can send events but cannot inspect workflow graphs.
        // In this case keep native Loops activation and unsubscribe enforcement.
        const lists = await fetch(api + "lists", { headers: auth(), signal: AbortSignal.timeout(10000) });
        const ready = lists.ok && (await lists.json()).some((l) => l.id === mailingList && !l.isPublic);
        await ctx.runMutation(ref("setReady"), { ready });
        return { status: "Workflow status unavailable", ready };
      }
      throw Error("Could not check deal email status (" + response.status + ")");
    }
    const info = await response.json();
    const ready = info.status === "Sending" && info.id === workflow && info.mailingListId === mailingList;
    await ctx.runMutation(ref("setReady"), { ready });
    return { status: info.status, ready };
  },
});

// Read-only diagnostics. Do not return provider content, credentials or contacts.
export const checkConfiguration = internalAction({
  args: {},
  handler: async () => {
    if (!process.env.LOOPS_API_KEY) return { configured: false };
    const checks = {};
    for (const endpoint of ["api-key", "transactional", "lists"]) {
      const r = await fetch(api + endpoint, { headers: auth(), signal: AbortSignal.timeout(10000) });
      checks[endpoint] = r.status;
      if (!r.ok) continue;
      const result = await r.json();
      if (endpoint === "transactional") {
        checks.template = result.data.some((t) => t.id === privateTemplate);
        checks.invite = result.data.some((t) => t.id === "cmxbg5fg30xhr0k1320ufgn7i");
      }
      if (endpoint === "lists")
        checks.list = result.some((list) => list.id === mailingList && !list.isPublic);
    }
    return checks;
  },
});
