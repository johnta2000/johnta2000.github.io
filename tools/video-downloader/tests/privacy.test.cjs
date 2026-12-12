const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { build } = require("esbuild");

const owner = { subject: "account", email: "john@affil.ai", issuer: "https://clerk.john-ta.com" };
const context = identity => ({ auth: { getUserIdentity: async () => identity } });
const fileRequest = range => new Request("https://example.org/video-file?id=job", {
  headers: { Range: range },
});
let downloads;
before(async () => {
  const result = await build({
    entryPoints: [path.join(__dirname, "../../../convex/videoDownloads.ts")],
    bundle: true, write: false, platform: "node", format: "cjs",
    plugins: [{ name: "handlers", setup(builder) {
      builder.onResolve({ filter: /_generated\/server$/ }, () => ({ path: "handlers", namespace: "test" }));
      builder.onLoad({ filter: /.*/, namespace: "test" }, () => ({
        contents: "export const query=x=>x, internalQuery=query, mutation=query, internalMutation=query, httpAction=query;",
      }));
    } }],
  });
  const module = { exports: {} };
  vm.runInNewContext(result.outputFiles[0].text, {
    module, exports: module.exports, process: { env: {} }, require, URL, Response, console,
    fetch: async (url, options) => {
      assert.equal(url, "https://storage.example/synthetic");
      assert.equal(options.headers.Range, "bytes=0-2");
      return new Response("abc", { status: 206, headers: { "Content-Range": "bytes 0-2/6" } });
    },
  });
  downloads = module.exports;
});

test("anonymous, non-owner, unverified, and wrong-issuer calls stop before touching data", async () => {
  for (const identity of [null, { ...owner, email: "visitor@example.org" },
    { ...owner, emailVerified: false }, { ...owner, issuer: "https://wrong.example" },
    { ...owner, subject: undefined }]) {
    const ctx = context(identity);
    for (const path of ["requestDownload", "listMine", "workerStatus", "fileForOwner"]) {
      await assert.rejects(downloads[path].handler(ctx, { visitorId: "untrusted-visitor-id" }), /DOWNLOADER_ACCESS_REQUIRED/);
    }
    assert.equal((await downloads.videoFile(ctx, fileRequest("bytes=0-2"))).status, 403);
  }
});

test("only the authenticated owner’s unexpired jobs can return files", async () => {
  const ctx = context(owner);
  const job = { status: "ready", requesterSubject: "shared:legacy", fileSize: 6,
    storageId: "storage", expiresAt: Date.now() + 60000 };
  ctx.db = { normalizeId: () => "job", get: () => job };
  ctx.storage = { getUrl: async () => "https://storage.example/synthetic" };
  ctx.runQuery = (_, args) => downloads.fileForOwner.handler(ctx, args);
  assert.equal((await downloads.videoFile(ctx, fileRequest("bytes=0-2"))).status, 404);
  job.requesterSubject = owner.subject;
  const res = await downloads.videoFile(ctx, fileRequest("bytes=0-2"));
  assert.equal(res.status, 206);
  assert.equal(await res.text(), "abc");
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal((await downloads.videoFile(ctx, fileRequest("bytes=0-6"))).status, 416);
  job.expiresAt = Date.now() - 1;
  assert.equal((await downloads.videoFile(ctx, fileRequest("bytes=0-2"))).status, 404);
});

test("owner lookup scopes the queue by account and leaves worker access separate", async () => {
  const ctx = context({ ...owner, email: " JOHNTA2018@gmail.com ", emailVerified: true });
  ctx.db = {
    query: () => ({ withIndex(name, match) {
      assert.equal(name, "by_requester_created");
      match({ eq(field, id) {
        assert.equal(field, "requesterSubject");
        assert.equal(id, owner.subject);
      } });
      return { order: () => ({ take: async () => [{ status: "ready", storageId: "hidden", expiresAt: Date.now() + 1000 }] }) };
    } }),
  };
  const [job] = await downloads.listMine.handler(ctx, { visitorId: "untrusted-visitor-id" });
  assert.equal(job.status, "ready");
  assert.equal("storageId" in job || "downloadUrl" in job, false);
  await assert.rejects(downloads.heartbeat.handler(ctx, { secret: "" }), /not authorized/);
});
