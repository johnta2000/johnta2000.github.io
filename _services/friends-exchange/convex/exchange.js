import {
  queryGeneric as query,
  mutationGeneric as mutation,
  actionGeneric as action,
  makeFunctionReference,
  internalMutationGeneric as internalMutation,
} from "convex/server";
import { v, ConvexError } from "convex/values";
import { preferencesFor, savePreferences, queueActivity, syncSubscription } from "./notifications.js";
import { cleanTags, tagOptions, tagsFor } from "./tags.js";

const fail = (message) => {
  throw new ConvexError(message);
};
const clean = (x, max = 180, required = true) => {
  if (typeof x !== "string" || x.trim().length > max || (required && !x.trim()))
    fail("Check the required fields and text length.");
  return x.trim();
};
const ownerEmail = "johnta2018@gmail.com";
const inviteEmailTemplate = "cmxbg5fg30xhr0k1320ufgn7i";
const today = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
function day(x, optional = false) {
  if (!x && optional) return "";
  if (
    typeof x !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(x) ||
    !Number.isFinite(Date.parse(x)) ||
    new Date(x).toISOString().slice(0, 10) !== x
  )
    fail("Choose a valid date.");
  return x;
}
function emailAddress(x) {
  const s = clean(x, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail("Enter a valid email address.");
  return s;
}
const indexed = (ctx, t, i, value) => ctx.db.query(t).withIndex(i, (q) => q.eq(i, value));
async function record(ctx, table, id) {
  const key = typeof id === "string" && ctx.db.normalizeId(table, id);
  const doc = key && (await ctx.db.get(key));
  if (!doc) fail("This item is unavailable.");
  return doc;
}
async function credentials(ctx) {
  const i = await ctx.auth.getUserIdentity();
  if (!i || i.issuer !== "https://clerk.john-ta.com" || i.emailVerified === false || !i.email)
    fail("Sign in with your verified site email.");
  return { email: emailAddress(i.email), subject: i.subject };
}
async function user(ctx) {
  const i = await credentials(ctx),
    p = await indexed(ctx, "people", "subject", i.subject).unique();
  if (!p || p.state !== "active" || p.email !== i.email)
    fail("An invitation from John is required.");
  return { ...p, admin: p.email === ownerEmail };
}
export const verify = query({
  args: {},
  handler: async (ctx) => {
    const i = await credentials(ctx);
    const p = await indexed(ctx, "people", "email", i.email).unique();
    return p
      ? ["active", "invited"].includes(p.state) && (!p.subject || p.subject === i.subject)
      : i.email === ownerEmail;
  },
});
export const enter = mutation({
  args: {},
  handler: async (ctx) => {
    const i = await credentials(ctx);
    const p = await indexed(ctx, "people", "email", i.email).unique();
    if (!p) {
      if (i.email !== ownerEmail) fail("Ask John to invite this email to the Exchange.");
      await ctx.db.insert("people", { name: "John", label: "", state: "active", ...i });
      return;
    }
    if (
      p.state === "blocked" ||
      (p.subject && p.subject !== i.subject) ||
      !["active", "invited"].includes(p.state)
    )
      fail("Ask John to review your invitation.");
    if (!p.subject || p.state === "invited")
      await ctx.db.patch(p._id, { subject: i.subject, state: "active" });
  },
});
function stateOf(p) {
  return p.state === "Open" && p.expires && p.expires < today() ? "Expired" : p.state;
}
function listingForViewer(p, managed) {
  if (p.state !== "Sold" || managed) return p;
  return {
    _id: p._id,
    person: p.person,
    creator: p.creator,
    type: p.type,
    title: p.title,
    state: p.state,
  };
}
async function myReceipts(ctx, person) {
  const [sales, purchases] = await Promise.all(
    ["seller", "buyer"].map((role) => indexed(ctx, "receipts", role, person).collect()),
  );
  return [...sales, ...purchases.filter((r) => r.status !== "Withdrawn")]
    .sort((a, b) => b._creationTime - a._creationTime);
}
export const receiptImage = query({
  args: { receipt: v.id("receipts") },
  handler: async (ctx, { receipt }) => {
    const me = await user(ctx);
    const entry = await ctx.db.get(receipt);
    if (!entry || (entry.seller !== me._id && (entry.buyer !== me._id || entry.status === "Withdrawn")))
      fail("This receipt is unavailable.");
    const proof = await indexed(ctx, "receiptImages", "receipt", receipt).unique();
    if (!proof) fail("This receipt has no attachment.");
    return proof.image;
  },
});
export const board = query({
  args: {},
  handler: async (ctx) => {
    const me = await user(ctx),
      people = await ctx.db.query("people").collect();
    const names = Object.fromEntries(people.map((p) => [p._id, p.name]));
    const posts = await ctx.db.query("posts").order("desc").collect(),
      replies = await ctx.db.query("replies").collect();
    return {
      me: {
        id: me._id, name: me.name, admin: me.admin, notifications: preferencesFor(me),
        dealSync: me.dealSubscription ? (await ctx.db.get(me.dealSubscription))?.state : undefined,
        emailConfigured: Boolean(process.env.LOOPS_API_KEY),
        dealEmailReady: Boolean(process.env.LOOPS_API_KEY && (await ctx.db.query("notificationService").unique())?.ready),
      },
      receipts: await myReceipts(ctx, me._id),
      inviteEmailReady: me.admin && Boolean(process.env.LOOPS_API_KEY),
      people: people
        .filter((p) => me.admin || p.state === "active")
        .map((p) =>
          me.admin
            ? {
                id: p._id,
                name: p.name,
                label: p.label,
                email: p.email || "",
                state: p.state,
                inviteEmailSent: Boolean(p.inviteEmailSentAt),
              }
            : { id: p._id, name: p.name },
        ),
      plans: [], // Older clients expect this field when opening the board.
      tagOptions,
      posts: posts
        .filter((p) => !p.plan)
        .map((p) => ({
          ...listingForViewer(p, p.person === me._id || me.admin),
          tags: tagsFor(p),
          state: stateOf(p),
          seller: names[p.person],
          managed: p.person === me._id || me.admin,
          contact:
            people.find((a) => a._id === p.person)?.state === "active" ? names[p.person] : "John",
          replies: replies
            .filter(
              (r) => r.post === p._id && (p.person === me._id || me.admin || r.person === me._id),
            )
            .map((r) => ({ ...r, name: names[r.person] })),
        })),
    };
  },
});
function amount(raw, label, showUpTo = true) {
  const value = clean(raw ?? "", 32, false);
  if (!value) return "";
  if (value.toLowerCase() === "free") return "$0";
  const match = /^(up to\s+)?\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?$/i.exec(value);
  const dollars = match?.[2].replaceAll(",", "");
  if (!dollars || dollars.length > 9) fail("Enter a dollar amount for " + label + ".");
  const price = Number(dollars + (match[3] || ""));
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: price % 1 ? 2 : 0,
  }).format(price);
  return (match[1] && showUpTo ? "Up to " : "") + formatted;
}
function listing(d, originalDeadline = "") {
  const type = clean(d.type),
    expires = day(d.expires, true);
  if (
    !["offer", "request"].includes(type) ||
    (expires && expires !== originalDeadline && expires < today())
  )
    fail("Check the post type and deadline.");
  return {
    type,
    expires,
    title: clean(d.title, 100),
    ...(d.tags === undefined ? {} : { tags: cleanTags(d.tags) }),
    terms: clean(d.terms || "", 120, false),
    details: clean(d.details || "", 1200, false),
    ...(type === "offer"
      ? { value: amount(d.value, "Value"), askingPrice: amount(d.askingPrice, "Asking price") }
      : { maxBudget: amount(d.maxBudget, "Max budget", false) }),
  };
}
async function recordSale(ctx, me, d) {
  const p = await record(ctx, "posts", d.post);
  if (p.plan || p.type !== "offer" || p.state !== "Sold" || p.person !== me._id)
    fail("Only the seller can record a sold offer.");
  const buyer = await record(ctx, "people", d.buyer);
  if (buyer.state !== "active" || buyer._id === me._id) fail("Choose another active member.");
  const prior = await indexed(ctx, "receipts", "post", p._id).collect();
  if (prior.some((r) => r.status === "Pending" || r.status === "Confirmed"))
    fail("This listing already has a receipt. Open My receipts to review it.");
  const date = day(d.date);
  if (date > today()) fail("The sale date cannot be in the future.");
  const price = clean(d.amount, 32);
  if (/^up to/i.test(price)) fail("Enter the exact amount paid.");
  const image = d.image || "";
  if (image && (typeof image !== "string" || image.length > 800000 ||
      !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image)))
    fail("Choose a smaller receipt image and try again.");
  const receipt = await ctx.db.insert("receipts", {
    post: p._id,
    title: p.title,
    seller: me._id,
    sellerName: me.name,
    buyer: buyer._id,
    buyerName: buyer.name,
    amount: amount(price, "amount paid", false),
    date,
    note: clean(d.note || "", 1000, false),
    hasProof: Boolean(image),
    status: "Pending",
  });
  if (image) await ctx.db.insert("receiptImages", { receipt, image });
  return receipt;
}
async function change(ctx, me, op, d) {
  if (op === "notifications") return savePreferences(ctx, me, d);
  if (op === "receipt") return recordSale(ctx, me, d);
  if (op === "resolveReceipt") {
    const r = await record(ctx, "receipts", d.receipt);
    const allowed = (r.seller === me._id && d.status === "Withdrawn") ||
      (r.buyer === me._id && ["Confirmed", "Declined"].includes(d.status));
    if (!allowed) fail("You can’t take that action on this receipt.");
    if (r.status !== "Pending") fail("This receipt was already updated. Refresh to review it.");
    await ctx.db.patch(r._id, { status: d.status, resolvedAt: Date.now() });
    return r._id;
  }
  if (op === "invite" || op === "guest") {
    if (!me.admin) fail("Only John manages Exchange invitations.");
    const name = clean(d.name, 80),
      label = clean(d.label || "", 80, false);
    if (op === "guest") return await ctx.db.insert("people", { name, label, state: "guest" });
    const email = emailAddress(d.email),
      match = await indexed(ctx, "people", "email", email).unique();
    const target = d.person ? await record(ctx, "people", d.person) : null;
    if (target && target.state !== "guest") fail("Select an unlinked guest.");
    if (match) {
      if (!target || match.state !== "active")
        fail("This email already belongs to a member or invitation.");
      for (const post of (await ctx.db.query("posts").collect()).filter(
        (p) => p.person === target._id,
      ))
        await ctx.db.patch(post._id, { person: match._id });
      await ctx.db.delete(target._id);
      return match._id;
    }
    const values = { name, label, email, state: "invited" };
    if (target) {
      await ctx.db.patch(target._id, values);
      return target._id;
    }
    return await ctx.db.insert("people", values);
  }
  if (op === "revoke" || op === "label") {
    if (!me.admin) fail("Organizer access required.");
    const target = await record(ctx, "people", d.person);
    if (op === "label") await ctx.db.patch(target._id, { label: clean(d.label || "", 80, false) });
    else {
      if (target.email === ownerEmail) fail("The organizer must retain access.");
      await ctx.db.patch(target._id, { state: "blocked" });
      if (preferencesFor(target).deals !== "off") await syncSubscription(ctx, target._id);
    }
    return target._id;
  }
  if (op === "profile") {
    await ctx.db.patch(me._id, { name: clean(d.name, 80) });
    return me._id;
  }
  if (op === "post") {
    const fields = listing(d);
    if (d.plan) fail("Seat listings are unavailable. Open the board to post an offer.");
    let person = me._id;
    if (d.person && d.person !== me._id) {
      if (!me.admin) fail("Only John can post on someone’s behalf.");
      person = (await record(ctx, "people", d.person))._id;
    }
    return await ctx.db.insert("posts", {
      ...fields,
      state: "Open",
      person,
      creator: me._id,
    });
  }
  if (op === "editPost") {
    const p = await record(ctx, "posts", d.post);
    if (p.plan || (p.person !== me._id && !me.admin))
      fail("Only the listing owner or organizer can edit this post.");
    // Validate only submitted tags. Older posts may still have custom labels.
    const { type, ...fields } = listing({ ...p, ...d, type: p.type, tags: d.tags }, p.expires);
    const changes = Object.fromEntries(
      Object.entries(fields).filter(([field]) => Object.hasOwn(d, field)),
    );
    await ctx.db.patch(p._id, changes);
    return p._id;
  }
  if (op === "reply" || op === "close" || op === "sold") {
    const p = await record(ctx, "posts", d.post);
    if (p.plan) fail("This listing is unavailable.");
    if (op !== "reply") {
      if (p.person !== me._id && !me.admin) fail("Only the seller or organizer can change this status.");
      if (op === "sold" && p.type !== "offer") fail("Only offers can be marked as sold.");
      if (op === "close" && p.state === "Sold") fail("This listing has already sold.");
      if (p.state !== "Sold")
        await ctx.db.patch(p._id, op === "sold" ? { state: "Sold", soldAt: Date.now() } : { state: "Closed" });
      return p._id;
    }
    if (stateOf(p) !== "Open" || p.person === me._id)
      fail("This listing cannot receive your reply.");
    return await ctx.db.insert("replies", {
      post: p._id,
      person: me._id,
      message: clean(d.message, 800),
    });
  }
  fail("Unknown action.");
}
export const save = mutation({
  args: { op: v.string(), key: v.string(), data: v.any() },
  handler: async (ctx, { op, key, data }) => {
    const me = await user(ctx);
    clean(key, 80);
    const prior = await ctx.db
      .query("commands")
      .withIndex("request", (q) => q.eq("person", me._id).eq("key", key))
      .unique();
    // Store proof only once, in the participant-only image table.
    const fingerprint = op === "receipt"
      ? JSON.stringify([data.post, data.buyer, data.date, data.amount, data.note])
      : JSON.stringify(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)));
    if (prior) {
      if (prior.op !== op || (prior.fingerprint && prior.fingerprint !== fingerprint))
        fail("An earlier version was saved. Reopen the item before making changes.");
      if (op === "receipt") {
        const proof = await indexed(ctx, "receiptImages", "receipt", prior.result).unique();
        if ((proof?.image || "") !== (data.image || ""))
          fail("A different attachment was already saved. Open My receipts to review it.");
      }
      return prior.result;
    }
    const result = await change(ctx, me, op, data);
    await queueActivity(ctx, op, result);
    await ctx.db.insert("commands", { key, person: me._id, op, result, fingerprint });
    return result;
  },
});
export const startInviteEmail = internalMutation({
  args: { person: v.id("people") },
  handler: async (ctx, { person }) => {
    const me = await user(ctx);
    if (!me.admin) fail("Only John can send Exchange invitations.");
    const member = await record(ctx, "people", person);
    if (member.state === "active") return { status: "joined" };
    if (member.state !== "invited" || !member.email) fail("This invitation is unavailable.");
    if (member.inviteEmailSentAt) return { status: "sent" };
    if (!process.env.LOOPS_API_KEY)
      fail("Invitation email is unavailable. Share the Exchange link directly.");
    const now = Date.now();
    if ((member.inviteEmailLeaseUntil || 0) > now)
      fail("This invitation email is already being sent.");
    const key = member.inviteEmailKey || "friends-exchange-" + crypto.randomUUID();
    const leaseUntil = now + 60000;
    await ctx.db.patch(person, { inviteEmailKey: key, inviteEmailLeaseUntil: leaseUntil });
    return { status: "send", email: member.email, key, leaseUntil };
  },
});

export const finishInviteEmail = internalMutation({
  args: { person: v.id("people"), leaseUntil: v.number(), sent: v.boolean() },
  handler: async (ctx, { person, leaseUntil, sent }) => {
    const member = await ctx.db.get(person);
    if (!member || member.inviteEmailLeaseUntil !== leaseUntil) return;
    await ctx.db.patch(person, {
      inviteEmailLeaseUntil: undefined,
      ...(sent ? { inviteEmailSentAt: Date.now() } : {}),
    });
  },
});

export const sendInviteEmail = action({
  args: { person: v.id("people") },
  handler: async (ctx, { person }) => {
    const delivery = await ctx.runMutation(makeFunctionReference("exchange:startInviteEmail"), {
      person,
    });
    if (delivery.status !== "send") return delivery.status;
    let sent = false;
    try {
      const response = await fetch("https://app.loops.so/api/v1/transactional", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.LOOPS_API_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": delivery.key,
        },
        body: JSON.stringify({
          transactionalId: inviteEmailTemplate,
          email: delivery.email,
          addToAudience: false,
        }),
        signal: AbortSignal.timeout(10000),
      });
      // Retries use the same key and payload. A duplicate means Loops already accepted it.
      sent = response.status === 409 || (response.ok && (await response.json()).success === true);
    } catch {
      // Keep the same idempotency key for retries after an ambiguous response.
    } finally {
      await ctx.runMutation(makeFunctionReference("exchange:finishInviteEmail"), {
        person,
        leaseUntil: delivery.leaseUntil,
        sent,
      });
    }
    if (!sent) fail("The email couldn’t be sent. Try again or share the Exchange link directly.");
    return "sent";
  },
});

export const importGuestSample = internalMutation({
  args: { name: v.string(), title: v.string(), details: v.string(), terms: v.string() },
  handler: async (ctx, d) => {
    const prior = (await ctx.db.query("posts").collect()).find(
      (p) => p.sample && p.title === d.title,
    );
    if (prior) return prior._id;
    const person = await ctx.db.insert("people", {
      name: clean(d.name, 80),
      label: "",
      state: "guest",
    });
    return await ctx.db.insert("posts", {
      ...listing({ ...d, type: "offer" }),
      state: "Open",
      person,
      sample: true,
    });
  },
});
