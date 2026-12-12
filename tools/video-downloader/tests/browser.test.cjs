const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

const origin = "https://www.john-ta.com";
const tool = origin + "/tools/video-downloader/";
const root = path.join(__dirname, "../../..");
const cors = {
  "access-control-allow-origin": origin,
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, range",
};
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chrome", headless: true });
});
after(async () => browser?.close());

for (const width of [390, 1280]) {
  test("private queue, session changes and direct navigation at " + width, async () => {
    const context = await browser.newContext({ viewport: { width, height: 880 } });
    const calls = [];
    const errors = [];
    const jobs = [{ id: "file", title: "Synthetic clip", status: "ready", filename: "example.mp4",
      fileSize: 3, expiresAt: Date.now() + 60000 }];
    await context.addInitScript(() => {
      let listener;
      window.Clerk = {
        load: async () => {},
        addListener(fn) { listener = fn; },
        set(id) {
          this.session = id ? { id, getToken: async () => id } : null;
          listener?.({ session: this.session });
        },
        signOut() { this.set(null); },
      };
      window.Clerk.set(sessionStorage.getItem("account"));
    });
    await context.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) {
        const filename = url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname;
        return route.fulfill({ path: path.join(root, filename) });
      }
      if (!url.hostname.endsWith(".convex.cloud") && !url.hostname.endsWith(".convex.site")) {
        return route.abort();
      }
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      calls.push(req);
      if (req.headers().authorization !== "Bearer approved") {
        return route.fulfill({ headers: cors, json: { status: "error", errorData: "DOWNLOADER_ACCESS_REQUIRED" } });
      }
      if (url.pathname === "/video-file") {
        assert.equal(req.headers().range, "bytes=0-2");
        assert.equal(url.searchParams.get("id"), "file");
        return route.fulfill({ status: 206, headers: cors, body: "abc", contentType: "video/mp4" });
      }
      const { path: name, args } = req.postDataJSON();
      assert.equal("visitorId" in args, false);
      const value = name.endsWith("workerStatus") ? { online: true } : jobs;
      return route.fulfill({ headers: cors, json: { status: "success", value } });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(tool + "?preview=1");
    await page.locator("#sign-in").waitFor();
    assert.equal(calls.length, 0);
    assert.equal(await page.locator("#app").isVisible(), false);
    await page.evaluate(() => window.Clerk.set("denied"));
    await page.getByText(/doesn’t have access/).waitFor();
    assert.equal(await page.locator("#worker").isVisible(), false);
    await page.evaluate(() => { sessionStorage.setItem("account", "approved"); window.Clerk.set("approved"); });
    await page.getByText("Synthetic clip").waitFor();
    await page.goto(tool);
    await page.getByText("Synthetic clip").waitFor();
    await page.locator("#video-url").fill("https://youtu.be/example");
    await page.getByText("720p", { exact: true }).click();
    await page.reload();
    await page.locator("#app").waitFor();
    assert.equal(await page.locator("#video-url").inputValue(), "https://youtu.be/example");
    assert.equal(await page.locator("input[value='720']").isChecked(), true);
    await page.locator("#permission").check();
    await page.locator("#submit-download").click();
    await page.getByText("Added to your queue.").waitFor();
    const submit = calls.find(req => req.url().endsWith("/api/mutation"));
    assert.equal(submit.postDataJSON().args.quality, "720");
    const download = page.waitForEvent("download");
    await page.getByText("Save MP4").click();
    assert.equal((await download).suggestedFilename(), "example.mp4");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.goBack();
    await page.getByText("Synthetic clip").waitFor();
    await page.goForward();
    await page.getByText("Synthetic clip").waitFor();
    const other = await context.newPage();
    await other.goto(page.url());
    await other.locator("#sign-in").waitFor({ timeout: 4000 });
    await page.locator("#sign-out").click();
    await page.locator("#sign-in").waitFor();
    assert.equal(await page.locator("#jobs").textContent(), "");
    assert.equal(await page.locator("#worker").textContent(), "");
    assert.deepEqual(errors, []);
    await context.close();
  });
}
