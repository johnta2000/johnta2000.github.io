import test from "node:test";
import assert from "node:assert/strict";
import { dashboard, record, setFrequency, verify } from "../convex/dining.js";

test("only the configured verified site accounts can read dining data", async () => {
  process.env.DINING_VIEWER_EMAILS = "first@example.test, second@example.test";
  const member = { issuer: "https://clerk.john-ta.com", subject: "member", email: "FIRST@example.test" };
  const ctx = identity => ({ auth: { getUserIdentity: async () => identity } });
  for (const identity of [null, { ...member, issuer: "other" }, { ...member, subject: "" },
    { ...member, emailVerified: false }, { ...member, email: "different@example.test" }]) {
    assert.equal(await verify._handler(ctx(identity)), false);
    await assert.rejects(dashboard._handler(ctx(identity)), /DINING_ACCESS_REQUIRED/);
    await assert.rejects(setFrequency._handler(ctx(identity), {}), /DINING_ACCESS_REQUIRED/);
  }
  assert.equal(await verify._handler(ctx(member)), true);
  assert.equal(await verify._handler(ctx({ ...member, email: "second@example.test", emailVerified: true })), true);
  delete process.env.DINING_VIEWER_EMAILS;
  assert.equal(await verify._handler(ctx(member)), false);
});

test("frequency settings preserve the daily hour and reject conflicting edits", async () => {
  process.env.DINING_VIEWER_EMAILS = "member@example.test";
  const watch = { _id: "watch", jobId: "dinner", targets: [{ date: "2099-05-24" }] };
  const job = { id: "dinner", schedule: "Every day · 10:00 AM PT · through May 24, 2099" };
  const inventory = { checkedAt: 1, jobs: [job] };
  const ctx = { auth: { getUserIdentity: async () => ({ issuer: "https://clerk.john-ta.com", subject: "member", email: "member@example.test" }) },
    db: { get: async () => watch, query: () => ({ unique: async () => inventory, collect: async () => [watch] }),
      patch: async (_, change) => Object.assign(watch, change) } };
  const set = (minutes, revision) => setFrequency._handler(ctx, { id: "watch", minutes, revision });
  const view = async () => (await dashboard._handler(ctx)).watches[0];
  await set(180, 0);
  await set(180, 0);
  assert.equal(watch.frequency.revision, 1);
  assert.equal((await view()).currentMinutes, 1440);
  assert.equal((await view()).requestedMinutes, 180);
  await assert.rejects(set(60, 0), /SCHEDULE_CHANGED/);
  job.schedule = "Every 3 hours · through May 24, 2099";
  inventory.checkedAt = Date.now() + 1;
  assert.equal((await view()).requestedMinutes, null);
  await set(1440, 1);
  assert.equal(watch.frequency.dailyHour, 10);
  delete process.env.DINING_VIEWER_EMAILS;
});

test("retries, incomplete checks, and out-of-order reports preserve the latest confirmed slots", async () => {
  const watch = { _id: "id", jobId: "dinner", targets: [{ date: "2028-05-24" }, { date: "2028-05" }] };
  const ctx = { db: { query: () => ({ withIndex: () => ({ unique: () => watch }) }),
    patch: async (_, change) => Object.assign(watch, change) } };
  const day = watch.targets[0].date;
  const send = (checkedAt, results, alerted) => record._handler(ctx, { jobId: "dinner", checkedAt, results, alerted });
  const open = { date: day, outcome: "available", slots: [day + "T18:00"] };
  await send(10, [open, { ...open, date: "2028-05" }], true);
  await send(10, [open], true);
  await send(30, [{ date: day, outcome: "inconclusive" }]);
  await send(20, [{ date: day, outcome: "unavailable" }, { date: "2028-05", outcome: "unavailable" }]);
  await send(10, [open]);
  assert.deepEqual(watch.targets[0], { date: day, attemptedAt: 30, confirmedAt: 20, outcome: "unavailable", slots: [] });
  assert.equal(watch.targets[1].outcome, "available");
  assert.equal(watch.targets[1].confirmedAt, 10);
  assert.equal(watch.lastAlertAt, 10);
  await assert.rejects(send(40, [{ ...open, slots: ["2028-05-25T18:00"] }]));
  await assert.rejects(send(40, [{ ...open, slots: [] }]));
  await assert.rejects(send(40, [{ ...open, date: "2028-05-26" }]));
  assert.equal(watch.targets[0].attemptedAt, 30);
  await send(50, [open]);
  assert.equal(watch.targets[0].outcome, "available");
  assert.equal(watch.targets[0].confirmedAt, 50);
});
