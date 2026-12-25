import assert from "node:assert/strict";
import { afterEach, beforeEach, test, mock } from "node:test";
import { setup } from "./fake.js";

beforeEach(() => {
  // Saving a board change may enqueue work, but must never contact the mail provider.
  mock.method(globalThis, "fetch", () => assert.fail("Unexpected network request"));
  for (const name of ["log", "warn", "error"]) mock.method(console, name, () => {});
});
afterEach(() => {
  assert.equal(globalThis.fetch.mock.callCount(), 0);
  mock.restoreAll();
});

const defaults = { deals: "off", replies: true, transactions: true, expirations: true };
const instant = { ...defaults, deals: "instant" };
const mute = { deals: "off", replies: false, transactions: false, expirations: false };
const offer = { type: "offer", title: "Weekend pass" };
const alerts = (rows) => rows("notificationJobs").filter((job) => job.kind !== "subscription");

test("only an active member can save preferences, visible only on their own profile", async () => {
  const { member, view, issue } = setup();
  const owner = await member("admin"), alice = await member("alice");
  const blocked = await member("blocked", { state: "blocked" });
  assert.deepEqual((await view(alice)).me.notifications, defaults);
  await issue(alice, "notifications", mute);
  await issue(owner, "notifications", instant);
  assert.deepEqual((await view(alice)).me.notifications, mute);
  const admin = await view(owner);
  assert.equal(admin.me.admin, true);
  assert.deepEqual(admin.me.notifications, instant);
  for (const board of [admin, await view(alice)]) {
    for (const person of board.people) assert.ok(!("notifications" in person));
  }
  await assert.rejects(issue(blocked, "notifications", instant));
  for (const invalid of [{ deals: "daily" }, { replies: 0 }, { transactions: "true" }, { expirations: null }]) {
    await assert.rejects(issue(alice, "notifications", { ...defaults, ...invalid }));
  }
  assert.deepEqual((await view(alice)).me.notifications, mute);
});

test("instant email is opt-in and excludes both the listing owner and the person posting", async () => {
  const { member, rows, issue } = setup();
  const admin = await member("admin", { notifications: instant });
  const alice = await member("alice", { notifications: instant });
  const bob = await member("bob");
  await issue(bob, "notifications", instant);
  await member("weekly", { notifications: { ...defaults, deals: "weekly" } });
  await member("new-member");
  for (const state of ["invited", "guest", "blocked"]) {
    await member(state, { state, notifications: instant });
  }
  const data = { ...offer, person: alice };
  const post = await issue(admin, "post", data, "create");
  assert.equal(await issue(admin, "post", data, "create"), post);
  await issue(alice, "editPost", { post, title: "Updated pass" });
  const request = await issue(alice, "post", { type: "request", title: "Seeking a pass" });
  const jobs = alerts(rows);
  assert.equal(jobs.length, 3);
  assert.ok(jobs.every((job) => job.kind === "instant"));
  assert.deepEqual(jobs.filter((j) => j.post === post).map((j) => j.person), [bob]);
  assert.deepEqual(jobs.filter((j) => j.post === request).map((j) => j.person).sort(), [admin, bob].sort());
  await issue(bob, "notifications", defaults);
  await issue(admin, "post", data);
  assert.equal(alerts(rows).length, 3);
});

test("only the active owner gets a private reply alert, without the message body", async () => {
  const { member, rows, issue } = setup();
  const admin = await member("admin"), alice = await member("alice"), bob = await member("bob");
  const post = await issue(admin, "post", { ...offer, person: alice });
  const reply = { post, message: "Private text for the listing owner" };
  await issue(bob, "reply", reply, "reply-1");
  await issue(bob, "reply", reply, "reply-1");
  await issue(alice, "notifications", mute);
  await issue(bob, "reply", reply);
  await issue(alice, "notifications", defaults);
  await issue(admin, "revoke", { person: alice });
  await issue(bob, "reply", reply);
  assert.deepEqual(alerts(rows).map((j) => [j.kind, j.person, j.post]), [["reply", alice, post]]);
  assert.ok(!JSON.stringify(alerts(rows)).includes(reply.message));
});

test("marking the same post sold again preserves its original roundup date", async (t) => {
  const { member, ctx, issue } = setup();
  const seller = await member("seller");
  const post = await issue(seller, "post", offer);
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  await issue(seller, "sold", { post });
  assert.equal((await ctx.db.get(post)).soldAt, now);
  Date.now.mock.mockImplementation(() => now + 8 * 86400000);
  await issue(seller, "sold", { post });
  assert.equal((await ctx.db.get(post)).soldAt, now);
});

for (const status of ["Confirmed", "Declined", "Withdrawn"]) {
  test("private receipt emails go only to the other party on creation and " + status, async () => {
    const { member, rows, issue } = setup();
    await member("admin");
    const seller = await member("seller"), buyer = await member("buyer");
    const post = await issue(seller, "post", offer);
    await issue(seller, "sold", { post });
    const data = { post, buyer, date: "2025-01-01", amount: "48.73", note: "Private receipt note" };
    const receipt = await issue(seller, "receipt", data, "sale");
    assert.equal(await issue(seller, "receipt", data, "sale"), receipt);
    const [actor, recipient] = status === "Withdrawn" ? [seller, buyer] : [buyer, seller];
    await issue(actor, "resolveReceipt", { receipt, status }, "resolve");
    await issue(actor, "resolveReceipt", { receipt, status }, "resolve");
    const jobs = alerts(rows);
    assert.deepEqual(jobs.map((j) => [j.kind, j.person, j.receipt, j.status]), [
      ["transaction", buyer, receipt, "Pending"],
      ["transaction", recipient, receipt, status],
    ]);
    assert.ok(!JSON.stringify(jobs).includes(data.note));
    assert.ok(!JSON.stringify(jobs).includes(data.amount));
  });
}

test("transaction emails respect each party’s preferences", async () => {
  const { member, rows, issue } = setup();
  const seller = await member("seller", { notifications: mute });
  const buyer = await member("buyer", { notifications: mute });
  const post = await issue(seller, "post", offer);
  await issue(seller, "sold", { post });
  const receipt = await issue(seller, "receipt", { post, buyer, date: "2025-01-01", amount: "10" });
  await issue(buyer, "resolveReceipt", { receipt, status: "Confirmed" });
  assert.deepEqual(alerts(rows), []);
});
