import assert from "node:assert/strict";
import { test } from "node:test";
import { setup } from "./fake.js";

test("members can tag offers and requests, with case-insensitive deduplication", async () => {
  const { member, issue, view } = setup();
  const seller = await member("seller"), other = await member("other");
  const post = await issue(seller, "post", {
    type: "offer", title: "Statement credit", tags: [" Airline ", "credit card", "airlines", "CHASE"],
  });
  await issue(other, "post", { type: "request", title: "Points", tags: ["Flying   Blue"] });
  const board = await view(other);
  assert.deepEqual(board.posts.map(p => p.tags), [["Flying Blue"], ["Airlines", "Credit cards", "Chase"]]);
  await assert.rejects(issue(other, "editPost", { post, tags: ["Hotels"] }), /owner/);
  await issue(seller, "editPost", { post, title: "Updated credit" });
  assert.deepEqual((await view(other)).posts[1].tags, ["Airlines", "Credit cards", "Chase"]);
  const admin = await member("admin");
  await issue(admin, "editPost", { post, tags: ["Hotels", "Bilt"] });
  assert.deepEqual((await view(other)).posts[1].tags, ["Hotels", "Bilt"]);
});

test("legacy titles are filterable without a migration and explicitly cleared tags stay empty", async () => {
  const { member, issue, view, rows } = setup();
  const seller = await member("seller");
  const post = await issue(seller, "post", {
    type: "offer", title: "Bilt Palladium hotel credit", details: "Chase and United", terms: "Amex",
  });
  assert.deepEqual((await view(seller)).posts[0].tags, ["Credit cards", "Hotels", "Bilt"]);
  assert.ok(!Object.hasOwn(rows("posts")[0], "tags"));
  await issue(seller, "editPost", { post, tags: [] });
  assert.deepEqual((await view(seller)).posts[0].tags, []);
  await issue(seller, "post", { type: "offer", title: "Alaska Airlines lounge pass" });
  assert.deepEqual((await view(seller)).posts[0].tags, ["Airlines", "Lounges", "Alaska Airlines"]);
});

test("invalid or excessive tags are rejected before writing, including on edits", async () => {
  const { member, issue, rows } = setup();
  const alice = await member("alice");
  for (const tags of ["Chase", null, [{}], [" "], ["A".repeat(25)], ["<b>"], ["a@b.com"], ["1","2","3","4","5"]]) {
    await assert.rejects(issue(alice, "post", { type: "offer", title: "Pass", tags }), /tag/);
  }
  assert.equal(rows("posts").length, 0);
  const post = await issue(alice, "post", { type: "offer", title: "Pass", tags: ["Lounge"] });
  await assert.rejects(issue(alice, "editPost", { post, tags: [null] }), /tag/);
  assert.deepEqual(rows("posts")[0].tags, ["Lounges"]);
});

test("sold listings keep their public tags without exposing transaction or listing details", async () => {
  const { member, issue, view } = setup();
  const seller = await member("seller"), other = await member("other");
  const post = await issue(seller, "post", {
    type: "offer", title: "Flight credit", tags: ["Airlines", "Delta"], details: "Private notes", askingPrice: "45",
  });
  await issue(seller, "sold", { post });
  const sold = (await view(other)).posts[0];
  assert.deepEqual(sold.tags, ["Airlines", "Delta"]);
  assert.equal(sold.state, "Sold");
  for (const key of ["details", "terms", "askingPrice", "soldAt"]) assert.ok(!(key in sold));
  await assert.rejects(view(await member("blocked", { state: "blocked" })), /invitation/);
});
