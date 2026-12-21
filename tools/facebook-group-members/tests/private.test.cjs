const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const base = "https://www.john-ta.com/tools/facebook-group-members/";
const html = fs.readFileSync(path.resolve(__dirname, "../index.html"), "utf8");
const js = fs.readFileSync(path.resolve(__dirname, "../app.js"), "utf8");
let browser;
before(async () => {
  browser = await chromium.launch(fs.existsSync(chromium.executablePath()) ? {} : { channel: "chrome" });
});
after(async () => browser?.close());

const groups = [
  { name: "Private sample group", url: "https://www.facebook.com/groups/synthetic123/", member_count: 10, displayed_count: "10 members" },
  { name: "A very long name for a group with missing data", url: "https://www.facebook.com/groups/synthetic456/", member_count: null, status: "sign_in_redirect" },
  { name: "Rounded <b>label</b>", url: "https://www.facebook.com/groups/synthetic789/", member_count: null, displayed_count: "2.4K members" },
];
const history = ["2026-01-01", "2026-01-02"].map((date, i) => ({ date, groups: i ? groups : groups.slice(0, 2) }));

async function open(t, { width = 1200, signedIn = true, denied = false, pending, query = "" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 840 } });
  t.after(() => context.close());
  const requests = [];
  await context.addInitScript(signedIn => {
    const token = "mock." + btoa(JSON.stringify({ aud: "convex" })) + ".mock";
    const session = { id: "synthetic-session", getToken: async () => token };
    window.Clerk = {
      session: signedIn ? session : null,
      load: async () => {},
      addListener: fn => { window.authChange = fn; fn({ session: window.Clerk.session }); },
      signOut: async () => { window.Clerk.session = null; window.authChange({ session: null }); },
    };
  }, signedIn);
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === "clerk.john-ta.com") return route.fulfill({ contentType: "text/javascript", body: "" });
    if (url.hostname === "merry-zebra-914.convex.cloud") {
      requests.push(request);
      if (pending) await pending;
      return route.fulfill({ json: denied ? { status: "error", errorData: "Sign in with an approved email" } :
        { status: "success", value: history } });
    }
    if (url.origin !== new URL(base).origin) return route.abort();
    if (url.pathname === "/assets/js/site-auth.js") return route.fulfill({ contentType: "text/javascript", path: path.resolve(__dirname, "../../../assets/js/site-auth.js") });
    if (url.pathname.endsWith("/app.js")) return route.fulfill({ contentType: "text/javascript", body: js });
    if (url.pathname === new URL(base).pathname) return route.fulfill({ contentType: "text/html", body: html });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(base + query);
  return { context, page, requests };
}

async function assertLocked(page) {
  assert.equal(await page.locator("#overview").isVisible(), false);
  assert.equal(await page.locator("#detail").isVisible(), false);
  assert.equal(await page.locator("#group-list tr, #history tr").count(), 0);
  assert.doesNotMatch(await page.content(), /Private sample group|synthetic123|2\.4k|10 members/);
  assert.equal(await page.evaluate(() => sessionStorage.length + localStorage.length), 0);
}

test("public files contain no directory and unauthorized users see no group information", async t => {
  assert.doesNotMatch(html + js, /data-group=|https:\/\/www\.facebook\.com\/groups\/[a-z0-9]/);
  const signedOut = await open(t, { signedIn: false, query: "?group=synthetic123" });
  await signedOut.page.locator("#sign-in").waitFor();
  assert.equal(signedOut.requests.length, 0);
  await assertLocked(signedOut.page);
  const redirect = new URL(await signedOut.page.locator("#sign-in").getAttribute("href")).searchParams.get("redirect_url");
  assert.equal(redirect, signedOut.page.url());
  assert.match(redirect, /\?group=g-[a-f0-9]{24}$/);
  const denied = await open(t, { denied: true });
  await denied.page.getByText("This account does not have access to the tracker.").waitFor();
  await assertLocked(denied.page);
});

for (const width of [375, 1280]) {
  test("approved directory, history navigation and session cleanup at width " + width, async t => {
    const { page, context, requests } = await open(t, { width });
    await page.locator("#overview").waitFor();
    assert.equal(requests.length, 1);
    assert.match(requests[0].headers().authorization, /^Bearer mock\./);
    assert.equal(requests[0].postDataJSON().path, "facebookGroupCounts:history");
    assert.equal(await page.locator("#group-list tr").count(), 3);
    assert.equal(await page.locator("#group-list b").count(), 0);
    assert.equal(await page.locator(".count").last().textContent(), "2.4k");
    assert.equal(await page.locator(".open-group").first().getAttribute("href"), groups[0].url);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator(".history-link").last().click();
    await page.locator("#detail").waitFor();
    assert.equal(await page.locator("#history tr").count(), 1);
    assert.equal(await page.locator("#trend-note").textContent(), "1 count so far");
    await page.goBack();
    await page.locator("#overview").waitFor();
    await page.locator(".history-link").first().click();
    await page.locator("#detail").waitFor();
    const target = page.url();
    assert.match(target, /\?group=g-[a-f0-9]{24}$/);
    assert.equal(await page.locator("#history tr").count(), 2);
    await page.goBack();
    await page.locator("#overview").waitFor();
    await page.goForward();
    await page.locator("#detail").waitFor();
    await page.reload();
    await page.locator("#detail").waitFor();
    const copied = await context.newPage();
    await copied.goto(target);
    await copied.locator("#detail").waitFor();
    assert.equal(await copied.locator("#title").textContent(), groups[0].name);
    await copied.locator("#sign-out").click();
    await copied.locator("#sign-in").waitFor();
    await assertLocked(copied);
    await page.goto(base + "?group=synthetic123");
    await page.locator("#detail").waitFor();
    assert.equal(page.url(), target);
    await page.evaluate(() => window.authChange({ session: null }));
    await assertLocked(page);
    await page.evaluate(() => window.dispatchEvent(new PopStateEvent("popstate")));
    await assertLocked(page);
  });
}

test("an old response cannot restore the directory after logout", async t => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const { page, requests } = await open(t, { pending });
  try {
    await page.waitForFunction(() => document.getElementById("access-status").textContent === "Loading groups…");
    await page.evaluate(() => window.authChange({ session: null }));
  } finally {
    release();
  }
  await page.locator("#sign-in").waitFor();
  assert.equal(requests.length, 1);
  await assertLocked(page);
});
