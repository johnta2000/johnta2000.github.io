import test from "node:test";
import assert from "node:assert/strict";
import { dashboard, record, verify } from "../convex/dining.js";

test("only the configured verified site accounts can read dining data", async () => {
  process.env.DINING_VIEWER_EMAILS = "first@example.test, second@example.test";
  const member = { issuer: "https://clerk.john-ta.com", subject: "member", email: "FIRST@example.test" };
  const ctx = identity => ({ auth: { getUserIdentity: async () => identity } });
  for (const identity of [null, { ...member, issuer: "other" }, { ...member, subject: "" },
    { ...member, emailVerified: false }, { ...member, email: "different@example.test" }]) {
    assert.equal(await verify._handler(ctx(identity)), false);
    await assert.rejects(dashboard._handler(ctx(identity)), /DINING_ACCESS_REQUIRED/);
  }
  assert.equal(await verify._handler(ctx(member)), true);
  assert.equal(await verify._handler(ctx({ ...member, email: "second@example.test", emailVerified: true })), true);
  delete process.env.DINING_VIEWER_EMAILS;
  assert.equal(await verify._handler(ctx(member)), false);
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
