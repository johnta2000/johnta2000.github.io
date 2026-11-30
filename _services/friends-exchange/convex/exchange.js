import {
  queryGeneric as query,
  mutationGeneric as mutation,
  internalMutationGeneric as internalMutation,
} from "convex/server";
import { v, ConvexError } from "convex/values";

const fail = (message) => {
  throw new ConvexError(message);
};
const clean = (x, max = 180, required = true) => {
  if (typeof x !== "string" || x.trim().length > max || (required && !x.trim()))
    fail("Check the required fields and text length.");
  return x.trim();
};
const ownerEmail = "johnta2018@gmail.com";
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
function dollars(x, signed = false) {
  if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(String(x)))
    fail("Enter a dollar amount with up to two decimal places.");
  const cents = Math.round(Number(x) * 100);
  if (!cents || (!signed && cents < 0)) fail("Check the amount.");
  return cents;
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
export const board = query({
  args: {},
  handler: async (ctx) => {
    const me = await user(ctx),
      people = await ctx.db.query("people").collect();
    const names = Object.fromEntries(people.map((p) => [p._id, p.name]));
    const posts = await ctx.db.query("posts").order("desc").collect(),
      replies = await ctx.db.query("replies").collect();
    const plans = await ctx.db.query("plans").collect(),
      mine = [],
      full = new Set();
    for (const p of plans) {
      const manager = p.owner === me._id,
        seats = await indexed(ctx, "seats", "plan", p._id).collect(),
        own = seats.filter((s) => s.person === me._id);
      if (seats.filter((s) => ["invited", "active"].includes(s.state)).length >= p.capacity)
        full.add(p._id);
      if (!manager && !own.length) continue;
      const accepted = manager || own.some((s) => ["active", "ended"].includes(s.state));
      const related = accepted ? await indexed(ctx, "periods", "plan", p._id).collect() : [];
      const entries = accepted ? await indexed(ctx, "entries", "plan", p._id).collect() : [];
      mine.push({
        ...p,
        manager,
        accepted,
        ownerName: names[p.owner],
        seats: seats
          .filter((s) => manager || s.person === me._id)
          .map((s) => ({ ...s, name: names[s.person] })),
        periods: related
          .filter((per) => manager || per.shares.some((s) => s.person === me._id))
          .map((per) => ({
            ...per,
            shares: per.shares
              .filter((s) => manager || s.person === me._id)
              .map((s) => ({ ...s, name: names[s.person] })),
          })),
        entries: entries
          .filter((e) => manager || e.person === me._id)
          .map((e) => ({ ...e, name: names[e.person] || "Provider" })),
        pool:
          accepted && (manager || own.some((s) => s.state === "active"))
            ? entries.reduce(
                (sum, e) =>
                  sum + (e.kind === "payment" ? e.cents : e.kind === "bill" ? -e.cents : 0),
                0,
              )
            : null,
      });
    }
    return {
      me: { id: me._id, name: me.name, admin: me.admin },
      people: people
        .filter((p) => me.admin || p.state === "active")
        .map((p) =>
          me.admin
            ? { id: p._id, name: p.name, label: p.label, email: p.email || "", state: p.state }
            : { id: p._id, name: p.name },
        ),
      plans: mine,
      posts: posts.map((p) => ({
        ...p,
        state: stateOf(p) === "Open" && full.has(p.plan) ? "Filled" : stateOf(p),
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
function listing(d) {
  const type = clean(d.type),
    expires = day(d.expires, true);
  if (!["offer", "request"].includes(type) || (expires && expires < today()))
    fail("Check the post type and deadline.");
  return {
    type,
    expires,
    title: clean(d.title, 100),
    terms: clean(d.terms || "", 120, false),
    details: clean(d.details || "", 1000, false),
    state: "Open",
  };
}
async function change(ctx, me, op, d) {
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
    }
    return target._id;
  }
  if (op === "profile") {
    await ctx.db.patch(me._id, { name: clean(d.name, 80) });
    return me._id;
  }
  if (op === "post") {
    const fields = listing(d);
    let person = me._id,
      plan;
    if (d.person && d.person !== me._id) {
      if (!me.admin) fail("Only John can post on someone’s behalf.");
      person = (await record(ctx, "people", d.person))._id;
    }
    if (d.plan) {
      const p = await record(ctx, "plans", d.plan);
      if (p.owner !== me._id || person !== me._id || fields.type !== "offer")
        fail("Only the plan manager can list its seat.");
      const seats = await indexed(ctx, "seats", "plan", p._id).collect();
      if (seats.filter((s) => ["active", "invited"].includes(s.state)).length >= p.capacity)
        fail("All seats are assigned.");
      plan = p._id;
    }
    return await ctx.db.insert("posts", {
      ...fields,
      person,
      creator: me._id,
      ...(plan ? { plan } : {}),
    });
  }
  if (op === "reply" || op === "close") {
    const p = await record(ctx, "posts", d.post);
    if (op === "close") {
      if (p.person !== me._id && !me.admin) fail("Only the seller or organizer can close this.");
      await ctx.db.patch(p._id, { state: "Closed" });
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
  if (op === "plan") {
    const capacity = Number(d.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) fail("Choose 1–100 seats.");
    const id = await ctx.db.insert("plans", {
      owner: me._id,
      title: clean(d.title, 100),
      capacity,
      price: clean(d.price, 120),
      schedule: clean(d.schedule, 120),
      access: clean(d.access || "", 500, false),
    });
    await ctx.db.insert("seats", {
      person: me._id,
      plan: id,
      state: "active",
      start: day(d.start),
      end: "",
    });
    return id;
  }
  const p = await record(ctx, "plans", d.plan),
    manager = p.owner === me._id,
    seats = await indexed(ctx, "seats", "plan", p._id).collect();
  const occupied = seats.filter((s) => ["active", "invited"].includes(s.state)).length;
  if (op === "seatRequest" || op === "seatInvite") {
    let person = me._id;
    if (op === "seatInvite") {
      if (!manager) fail("Manager access required.");
      const target = await record(ctx, "people", d.person);
      if (target.state !== "active") fail("Invite this friend to the Exchange first.");
      person = target._id;
    } else {
      const post = await record(ctx, "posts", d.post);
      if (post.plan !== p._id || stateOf(post) !== "Open") fail("This opening is unavailable.");
    }
    if (
      occupied >= p.capacity ||
      seats.some((s) => s.person === person && !["ended", "declined"].includes(s.state))
    )
      fail("No available seat or an invitation already exists.");
    return await ctx.db.insert("seats", {
      plan: p._id,
      person,
      state: op === "seatInvite" ? "invited" : "requested",
      start: op === "seatInvite" ? day(d.start) : "",
      end: "",
    });
  }
  if (["approve", "accept", "decline", "end"].includes(op)) {
    const s = await record(ctx, "seats", d.seat);
    if (s.plan !== p._id) fail("Seat unavailable.");
    if (op === "approve" && manager && s.state === "requested" && occupied < p.capacity) {
      await ctx.db.patch(s._id, { state: "invited", start: day(d.start) });
    } else if (op === "accept" && s.person === me._id && s.state === "invited") {
      await ctx.db.patch(s._id, { state: "active" });
    } else if (
      op === "decline" &&
      (manager || s.person === me._id) &&
      ["invited", "requested"].includes(s.state)
    ) {
      await ctx.db.patch(s._id, { state: "declined" });
    } else if (
      op === "end" &&
      s.person !== p.owner &&
      (manager || s.person === me._id) &&
      s.state === "active"
    ) {
      const end = day(d.end);
      if (end < s.start || end > today())
        fail("Choose an end date between the start date and today.");
      await ctx.db.patch(s._id, { end, state: "ended" });
    } else fail("This seat action is unavailable.");
    return s._id;
  }
  if (!manager) fail("Only the plan manager records billing.");
  if (op === "period") {
    const start = day(d.start),
      end = day(d.end),
      total = dollars(d.total);
    if (end < start) fail("End the period on or after its start.");
    const history = await indexed(ctx, "periods", "plan", p._id).collect();
    if (history.some((x) => x.start <= end && start <= x.end))
      fail("Collection periods cannot overlap.");
    const days = new Map();
    for (const s of seats.filter((s) => ["active", "ended"].includes(s.state))) {
      const first = s.start > start ? s.start : start,
        last = s.end && s.end < end ? s.end : end;
      if (first <= last)
        days.set(
          s.person,
          (days.get(s.person) || 0) + 1 + (Date.parse(last) - Date.parse(first)) / 86400000,
        );
    }
    if (!days.size) fail("No members held seats in this period.");
    const sum = [...days.values()].reduce((a, b) => a + b);
    const weights = [...days]
      .map(([person, n]) => ({
        person,
        cents: Math.floor((total * n) / sum),
        rest: (total * n) % sum,
      }))
      .sort((a, b) => b.rest - a.rest || a.person.localeCompare(b.person));
    const extra = total - weights.reduce((n, s) => n + s.cents, 0);
    return await ctx.db.insert("periods", {
      plan: p._id,
      start,
      end,
      total,
      shares: weights.map((s, i) => ({ person: s.person, cents: s.cents + (i < extra ? 1 : 0) })),
    });
  }
  if (op === "entry") {
    const per = await record(ctx, "periods", d.period),
      kind = d.kind;
    if (per.plan !== p._id || !["payment", "bill", "adjustment"].includes(kind))
      fail("Choose a valid transaction.");
    if (kind !== "bill" && !per.shares.some((s) => s.person === d.person))
      fail("Select a member from this period.");
    return await ctx.db.insert("entries", {
      plan: p._id,
      period: per._id,
      kind,
      cents: dollars(d.amount, kind === "adjustment"),
      date: day(d.date),
      note: clean(d.note || "", 300, kind === "adjustment"),
      by: me._id,
      ...(kind === "bill" ? {} : { person: d.person }),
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
    const fingerprint = JSON.stringify(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)));
    if (prior) {
      if (prior.op !== op || (prior.fingerprint && prior.fingerprint !== fingerprint))
        fail("An earlier version was saved. Reopen the item before making changes.");
      return prior.result;
    }
    const result = await change(ctx, me, op, data);
    await ctx.db.insert("commands", { key, person: me._id, op, result, fingerprint });
    return result;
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
      person,
      sample: true,
    });
  },
});
