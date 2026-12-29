import assert from "node:assert/strict";
import { test } from "node:test";
import { setup } from "./fake.js";

test("members can tag offers and requests using the three board categories", async () => {
  const { member, issue, view } = setup();
  const seller = await member("seller"), other = await member("other");
  const post = await issue(seller, "post", {
    type: "offer", title: "Statement credit", tags: ["Airlines", "Credit cards"],
  });
  await issue(other, "post", { type: "request", title: "Points", tags: ["Hotels", "Hotels"] });
  const board = await view(other);
  assert.deepEqual(board.tagOptions, ["Credit cards", "Airlines", "Hotels"]);
  assert.deepEqual(board.posts.map(p => p.tags), [["Hotels"], ["Airlines", "Credit cards"]]);
  await assert.rejects(issue(other, "editPost", { post, tags: ["Hotels"] }), /owner/);
  await issue(seller, "editPost", { post, title: "Updated credit" });
  assert.deepEqual((await view(other)).posts[1].tags, ["Airlines", "Credit cards"]);
  const admin = await member("admin");
  await issue(admin, "editPost", { post, tags: ["Hotels"] });
  assert.deepEqual((await view(other)).posts[1].tags, ["Hotels"]);
});

test("legacy titles are filterable without a migration and explicitly cleared tags stay empty", async () => {
  const { member, issue, view, rows } = setup();
  const seller = await member("seller");
  const post = await issue(seller, "post", {
    type: "offer", title: "Bilt Palladium hotel credit", details: "Chase and United", terms: "Amex",
  });
  assert.deepEqual((await view(seller)).posts[0].tags, ["Credit cards", "Hotels"]);
  assert.ok(!Object.hasOwn(rows("posts")[0], "tags"));
  await issue(seller, "editPost", { post, tags: [] });
  assert.deepEqual((await view(seller)).posts[0].tags, []);
  await issue(seller, "post", { type: "offer", title: "Alaska Airlines lounge pass" });
  assert.deepEqual((await view(seller)).posts[0].tags, ["Airlines"]);
});

test("invalid or excessive tags are rejected before writing, including on edits", async () => {
  const { member, issue, rows } = setup();
  const alice = await member("alice");
  for (const tags of ["Chase", null, [{}], [" "], ["A".repeat(25)], ["<b>"], ["a@b.com"], ["Amex"], ["Credit cards", "Airlines", "Hotels"]]) {
    await assert.rejects(issue(alice, "post", { type: "offer", title: "Pass", tags }), /tag/);
  }
  assert.equal(rows("posts").length, 0);
  const post = await issue(alice, "post", { type: "offer", title: "Pass", tags: ["Airlines"] });
  await assert.rejects(issue(alice, "editPost", { post, tags: [null] }), /tag/);
  assert.deepEqual(rows("posts")[0].tags, ["Airlines"]);
});

test("sold listings keep their public tags without exposing transaction or listing details", async () => {
  const { member, issue, view } = setup();
  const seller = await member("seller"), other = await member("other");
  const post = await issue(seller, "post", {
    type: "offer", title: "Flight credit", tags: ["Airlines"], details: "Private notes", askingPrice: "45",
  });
  await issue(seller, "sold", { post });
  const sold = (await view(other)).posts[0];
  assert.deepEqual(sold.tags, ["Airlines"]);
  assert.equal(sold.state, "Sold");
  for (const key of ["details", "terms", "askingPrice", "soldAt"]) assert.ok(!(key in sold));
  await assert.rejects(view(await member("blocked", { state: "blocked" })), /invitation/);
});


test("previous custom labels are hidden and survive unrelated edits", async () => {
  const { ctx, member, issue, view } = setup();
  const owner = await member("owner");
  const post = await issue(owner, "post", { type: "offer", title: "Flight credit" });
  const previous = ["Credit cards", "Chase", "Airlines", "JSX"];
  await ctx.db.patch(post, { tags: previous });
  await issue(owner, "editPost", { post, askingPrice: "$35" });
  assert.deepEqual((await ctx.db.get(post)).tags, previous);
  assert.deepEqual((await view(owner)).posts[0].tags, ["Credit cards", "Airlines"]);
  await assert.rejects(issue(owner, "editPost", { post, tags: ["Hotels", "Airlines", "Credit cards"] }), /two tags/);
  await issue(owner, "editPost", { post, tags: ["Hotels"] });
  assert.deepEqual((await view(owner)).posts[0].tags, ["Hotels"]);
});
