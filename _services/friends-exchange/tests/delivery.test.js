import assert from "node:assert/strict";
import { test } from "node:test";
import { getFunctionName } from "convex/server";
import * as mail from "../convex/notifications.js";
import { setup } from "./fake.js";

const hour = 3600000;
const offer = { type: "offer", title: "Concert pass", details: "Hidden details", askingPrice: "12" };
const prefs = (deals) => ({ deals, replies: true, expirations: true, transactions: true });

async function fixture(t) {
  const db = setup(), { ctx, rows, issue, member } = db;
  const calls = [], responses = [];
  let clock = Date.parse("2027-01-02T16:00:00Z");
  t.mock.method(Date, "now", () => clock);
  t.mock.method(console, "error", () => {});
  const key = process.env.LOOPS_API_KEY;
  process.env.LOOPS_API_KEY = "mock-key";
  t.after(() => {
    if (key === undefined) delete process.env.LOOPS_API_KEY;
    else process.env.LOOPS_API_KEY = key;
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { method, headers, body } = options;
    calls.push({ url, method, headers, body: JSON.parse(body) });
    const status = responses.shift() ?? 200;
    if (status === 0) throw Error("Timeout");
    return { status, ok: status === 200, json: async () => ({ success: status === 200 }) };
  });
  ctx.runMutation = (ref, args) => mail[getFunctionName(ref).split(":")[1]]._handler(ctx, args);
  await ctx.db.insert("notificationService", { ready: true });
  const seller = await member("seller"), buyer = await member("buyer");
  const jobs = (kind) => rows("notificationJobs").filter((j) => j.kind === kind);
  const send = (row) => mail.deliver._handler(ctx, { job: row._id });
  const subscribe = async (frequency) => {
    await issue(buyer, "notifications", prefs(frequency));
    await send(jobs("subscription").at(-1));
  };
  return {
    ...db, calls, responses, jobs, send, subscribe, seller, buyer,
    schedule: () => mail.schedule._handler(ctx, {}),
    advance: (ms) => { clock += ms; },
    setTime: (time) => { clock = Date.parse(time); },
  };
}

test("only explicit opt-in updates the list, and deal events preserve footer unsubscribes", async (t) => {
  const { calls, jobs, issue, seller, buyer, subscribe, send } = await fixture(t);
  await subscribe("weekly");
  assert.match(calls[0].url, /contacts\/update$/);
  assert.equal(calls[0].method, "PUT");
  assert.deepEqual(Object.values(calls[0].body.mailingLists), [true]);
  assert.ok(!("subscribed" in calls[0].body));
  await issue(buyer, "notifications", prefs("instant"));
  assert.equal(jobs("subscription").length, 1);
  const post = await issue(seller, "post", offer);
  await send(jobs("instant")[0]);
  await send(jobs("instant")[0]);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /events\/send$/);
  const { body } = calls[1];
  assert.deepEqual(Object.keys(body).sort(), ["email", "eventName", "eventProperties"]);
  assert.equal(body.email, "buyer@example.test");
  assert.equal(body.eventName, "tradeingtonBoardUpdate");
  assert.ok(body.eventProperties.link.endsWith("#post/" + post));
  assert.match(body.eventProperties.details, /Asking \$12/);
  assert.ok(!JSON.stringify(body).includes(offer.details));
  await subscribe("off");
  assert.deepEqual(Object.values(calls.at(-1).body.mailingLists), [false]);
});

test("deal waits for subscription and delivers a request only once", async (t) => {
  const { calls, jobs, issue, seller, buyer, send, advance } = await fixture(t);
  await issue(buyer, "notifications", prefs("instant"));
  await issue(seller, "post", { type: "request", title: "Pass", maxBudget: "8" });
  await send(jobs("instant")[0]);
  assert.equal(calls.length, 0);
  assert.equal(jobs("instant")[0].attempts, 0);
  await send(jobs("subscription")[0]);
  advance(30000);
  await send(jobs("instant")[0]);
  assert.equal(calls.length, 2);
  assert.match(calls.at(-1).body.eventProperties.details, /Budget \$8/);
});

test("a late opt-in cannot replace a newer opt-out", async (t) => {
  const { ctx, issue, buyer, jobs, send, calls } = await fixture(t);
  await issue(buyer, "notifications", prefs("instant"));
  const job = jobs("subscription")[0]._id;
  const { attempt } = await mail.prepare._handler(ctx, { job });
  await issue(buyer, "notifications", prefs("off"));
  await send(jobs("subscription").at(-1));
  await mail.finish._handler(ctx, { job, attempt, code: 200, accepted: true });
  await send(jobs("subscription").at(-1));
  assert.deepEqual(calls.map((c) => Object.values(c.body.mailingLists)), [[false], [false]]);
});

for (const change of ["sold", "close", "unsubscribe", "revoke", "expire"]) {
  test("a queued deal is suppressed after " + change, async (t) => {
    const { ctx, issue, jobs, calls, buyer, seller, member, subscribe, send } = await fixture(t);
    await subscribe("instant");
    const post = await issue(seller, "post", offer);
    if (change === "unsubscribe") await issue(buyer, "notifications", prefs("off"));
    else if (change === "revoke") await issue(await member("admin"), "revoke", { person: buyer });
    else if (change === "expire") await ctx.db.patch(post, { expires: "2026-12-31" });
    else await issue(seller, change, { post });
    await send(jobs("instant")[0]);
    assert.equal(jobs("instant")[0].state, "skipped");
    assert.equal(calls.length, 1);
  });
}

test("reply retries retain one idempotency key, without including private text", async (t) => {
  const { issue, seller, buyer, jobs, calls, responses, send, advance } = await fixture(t);
  const post = await issue(seller, "post", offer);
  await issue(buyer, "reply", { post, message: "Secret reply" });
  responses.push(0, 429, 503, 409);
  const [job] = jobs("reply");
  for (const delay of [0, 30000, 90000, 270000]) {
    advance(delay);
    await send(job);
    await send(job);
  }
  assert.equal(calls.length, 4);
  assert.equal(jobs("reply")[0].state, "accepted");
  assert.ok(calls[0].headers["Idempotency-Key"]);
  assert.equal(new Set(calls.map((c) => c.headers["Idempotency-Key"])).size, 1);
  const { body, url } = calls[0];
  assert.match(url, /transactional$/);
  assert.equal(body.addToAudience, false);
  assert.equal(body.email, "seller@example.test");
  assert.ok(body.dataVariables.link.endsWith("#post/" + post));
  assert.doesNotMatch(JSON.stringify(body), /Secret|Hidden|buyer|Concert/);
});

test("abandoned attempts recover, stale finish is ignored, and permanent errors do not retry", async (t) => {
  const { ctx, issue, buyer, seller, responses, calls, send, jobs, advance } = await fixture(t);
  const post = await issue(seller, "post", offer);
  await issue(buyer, "reply", { post, message: "Test" });
  const [row] = jobs("reply"), job = row._id;
  const first = await mail.prepare._handler(ctx, { job });
  await send(row);
  assert.equal(calls.length, 0);
  advance(90001);
  ctx.scheduled.length = 0;
  await mail.recover._handler(ctx, {});
  assert.deepEqual(ctx.scheduled.map((s) => s.args), [{ job }]);
  responses.push(400);
  await send(row);
  await mail.finish._handler(ctx, { job, attempt: first.attempt, accepted: true, code: 200 });
  advance(hour);
  await send(row);
  assert.equal(calls.length, 1);
  assert.equal(jobs("reply")[0].state, "failed");
});

for (const status of ["Confirmed", "Declined", "Withdrawn"]) {
  test("stale receipt requests are skipped after " + status + " and details stay private", async (t) => {
    const { issue, buyer, seller, jobs, send, calls } = await fixture(t);
    const post = await issue(seller, "post", offer);
    await issue(seller, "sold", { post });
    const receipt = await issue(seller, "receipt", {
      post, buyer, date: "2026-01-02", amount: "17.43", note: "Secret proof", image: "data:image/jpeg;base64,/9j/AAAA",
    });
    const withdrawn = status === "Withdrawn";
    await issue(withdrawn ? seller : buyer, "resolveReceipt", { receipt, status });
    for (const job of jobs("transaction")) await send(job);
    assert.deepEqual(jobs("transaction").map((j) => j.state), ["skipped", "accepted"]);
    assert.equal(calls.length, 1);
    const { body } = calls[0];
    assert.equal(body.email, withdrawn ? "buyer@example.test" : "seller@example.test");
    assert.ok(body.dataVariables.link.endsWith(withdrawn ? "#receipts" : "#receipt/" + receipt));
    assert.doesNotMatch(JSON.stringify(body), /Secret|17\.43|jpeg|Concert/);
  });
}

for (const [start, end] of [
  ["2027-03-08T02:00:00Z", "2027-03-15T01:00:00Z"],
  ["2027-11-01T01:00:00Z", "2027-11-08T02:00:00Z"],
]) {
  test("Sunday at 6 pm Pacific includes exactly the DST week ending " + end, async (t) => {
    const { seller, buyer, issue, calls, jobs, send, subscribe, schedule, advance, setTime } = await fixture(t);
    await subscribe("weekly");
    setTime(start);
    advance(-1);
    await issue(seller, "post", { ...offer, title: "Older" });
    advance(1);
    await issue(seller, "post", { ...offer, title: "Fresh" });
    const sold = await issue(seller, "post", { ...offer, title: "Sold pass" });
    await issue(seller, "sold", { post: sold });
    await issue(buyer, "post", { ...offer, title: "Own" });
    setTime(end);
    advance(-1);
    await schedule();
    assert.equal(jobs("weekly").length, 0);
    advance(1);
    await issue(seller, "post", { ...offer, title: "Future" });
    await schedule();
    await schedule();
    assert.equal(jobs("weekly").length, 1);
    await send(jobs("weekly")[0]);
    const { eventProperties: digest } = calls.at(-1).body;
    assert.match(digest.description, /Fresh/);
    assert.match(digest.details, /Older/);
    assert.match(digest.details, /Sold pass/);
    assert.doesNotMatch(JSON.stringify(digest), /Own|Hidden|Future|\$12/);
    advance(7 * 24 * hour);
    await schedule();
    advance(7 * 24 * hour);
    await schedule();
    assert.equal(jobs("weekly").length, 2, "quiet weeks are skipped");
  });
}

test("only owners get one reminder two Pacific days before expiry, with stale deadlines skipped", async (t) => {
  const { ctx, seller, buyer, jobs, schedule, advance, send, calls } = await fixture(t);
  const expires = "2027-01-04";
  const add = (fields = {}) => ctx.db.insert("posts", { person: seller, state: "Open", expires, ...fields });
  const current = await add(), extended = await add();
  await add({ state: "Sold" });
  await add({ expires: "2027-01-05" });
  await ctx.db.patch(buyer, { notifications: { ...prefs("off"), expirations: false } });
  await add({ person: buyer });
  await schedule();
  assert.equal(jobs("expiration").length, 0, "no early morning reminders");
  advance(hour);
  await schedule();
  await schedule();
  await ctx.db.patch(extended, { expires: "2027-01-06" });
  advance(1000);
  assert.equal(jobs("expiration").length, 2);
  for (const job of jobs("expiration")) await send(job);
  assert.equal(calls.length, 1);
  const { body } = calls[0];
  assert.equal(body.email, "seller@example.test");
  assert.ok(body.dataVariables.link.endsWith("#post/" + current));
  assert.ok(body.dataVariables.message.includes(expires));
});

test("a draft or incorrectly targeted workflow suppresses deals without disabling private updates", async (t) => {
  const { ctx, issue, buyer, seller, calls, jobs, subscribe, send } = await fixture(t);
  await subscribe("instant");
  const [list] = Object.keys(calls[0].body.mailingLists);
  const status = async (state, mailingListId) => {
    globalThis.fetch.mock.mockImplementationOnce(async (url) => ({
      ok: true,
      json: async () => ({ status: state, id: url.split("/").at(-1), mailingListId }),
    }));
    return (await mail.checkWorkflow._handler(ctx, {})).ready;
  };
  assert.equal(await status("Sending", "different-list"), false);
  assert.equal(await status("Draft", list), false);
  const post = await issue(seller, "post", offer);
  await send(jobs("instant")[0]);
  assert.equal(calls.length, 1);
  await issue(buyer, "reply", { post, message: "Private" });
  await send(jobs("reply")[0]);
  assert.match(calls.at(-1).url, /transactional$/);
  assert.equal(await status("Sending", list), true);
  await issue(seller, "post", offer);
  await send(jobs("instant").at(-1));
  assert.match(calls.at(-1).url, /events\/send$/);
});

test("pending receipt links are private and stale notices age out", async (t) => {
  const { issue, buyer, seller, jobs, calls, send, advance } = await fixture(t);
  const post = await issue(seller, "post", offer);
  await issue(seller, "sold", { post });
  const receipt = await issue(seller, "receipt", {
    post, buyer, date: "2026-01-02", amount: "17.43", note: "Secret proof",
  });
  await send(jobs("transaction")[0]);
  assert.equal(calls[0].body.email, "buyer@example.test");
  assert.ok(calls[0].body.dataVariables.link.endsWith("#receipt/" + receipt));
  assert.doesNotMatch(JSON.stringify(calls[0].body), /Secret|17\.43|Concert/);
  await issue(buyer, "resolveReceipt", { receipt, status: "Confirmed" });
  advance(12 * hour);
  await send(jobs("transaction")[1]);
  assert.equal(calls.length, 1);
  assert.equal(jobs("transaction")[1].state, "failed");
});

test("a delayed weekly digest omits listings that expired overnight", async (t) => {
  const { ctx, seller, jobs, schedule, advance, send, calls, subscribe, setTime } = await fixture(t);
  await subscribe("weekly");
  await ctx.db.insert("posts", { person: seller, state: "Open", title: "Pass", expires: "2027-01-03" });
  setTime("2027-01-04T02:00:00Z");
  await schedule();
  advance(7 * hour);
  await send(jobs("weekly")[0]);
  assert.equal(calls.length, 1);
  assert.equal(jobs("weekly")[0].state, "skipped");
});

test("with no key, retain saved consent but never replay old alerts on activation", async (t) => {
  const { ctx, issue, seller, buyer, jobs, calls, subscribe, send, advance, view } = await fixture(t);
  delete process.env.LOOPS_API_KEY;
  assert.equal((await mail.checkWorkflow._handler(ctx, {})).ready, false);
  assert.equal((await view(buyer)).me.emailConfigured, false);
  await subscribe("weekly");
  assert.equal(jobs("subscription")[0].state, "pending");
  const post = await issue(seller, "post", offer);
  await issue(buyer, "reply", { post, message: "Earlier reply" });
  await send(jobs("reply")[0]);
  assert.equal(jobs("reply")[0].state, "skipped");
  advance(2 * 24 * hour);
  ctx.scheduled.length = 0;
  await mail.recover._handler(ctx, {});
  assert.equal(ctx.scheduled.length, 0);
  assert.equal(calls.length, 0);
  process.env.LOOPS_API_KEY = "mock-key";
  await mail.recover._handler(ctx, {});
  assert.deepEqual(ctx.scheduled.map((s) => s.args.job), [jobs("subscription")[0]._id]);
  await send(jobs("subscription")[0]);
  assert.equal(calls.length, 1);
  assert.equal(jobs("subscription")[0].state, "accepted");
  assert.match(calls[0].url, /contacts\/update$/);
});
