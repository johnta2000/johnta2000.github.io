const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../../..');
// The route handler serves the site and the sign-in fixture entirely offline.
const origin = 'https://www.john-ta.com';
const url = origin + '/tools/dining/';
const localFile = pathToFileURL(path.join(root, 'tools/dining/index.html')).href;
const stamp = Date.now();
const base = { restRef: '100', partySize: 2, preferredTime: null, status: 'ACTIVE', schedule: 'Every day · 8:00 AM PT',
  dailyHour: 8, currentMinutes: 1440, requestedMinutes: null, scheduleRevision: 0,
  alertChannel: '#test-alerts', alertUrl: 'https://example.slack.com/archives/test', lastAlertAt: null };
const sample = { scheduleSyncedAt: stamp, watches: [
  { ...base, id: 'opaque-first', restaurant: 'Garden Dining', preferredTime: '18:30',
    targets: [{ date: '2031-05-24', attemptedAt: stamp, confirmedAt: stamp, outcome: 'available', slots: ['2031-05-24T18:30'] }] },
  { ...base, id: 'opaque-second', restaurant: 'Orchard Kitchen',
    targets: [{ date: '2031-06-04', attemptedAt: stamp, confirmedAt: stamp - 60000, outcome: 'unavailable', slots: [] }] },
] };

for (const width of [390, 1280]) test('Dining access, refresh and shareable watch URLs at ' + width + 'px', async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width, height: 840 }, isMobile: width < 600 });
    const snapshot = structuredClone(sample);
    let failFirstSave = true;
    let delay, started;
    const errors = [];
    await context.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.protocol === 'file:') return route.continue();
      if (u.origin === origin) {
        const file = u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname;
        return route.fulfill({ path: path.join(root, file) });
      }
      if (u.pathname === '/api/query') {
        if (started) started();
        if (delay) await delay;
        const allowed = route.request().headers().authorization === 'Bearer member';
        return route.fulfill({ json: allowed ? { status: 'success', value: snapshot } :
          { status: 'error', errorData: 'DINING_ACCESS_REQUIRED' } });
      }
      if (u.pathname === '/api/mutation') {
        assert.equal(route.request().headers().authorization, 'Bearer member');
        const { path, args } = route.request().postDataJSON();
        assert.equal(path, 'dining:setFrequency');
        assert.deepEqual(args, { id: 'opaque-first', minutes: 60, revision: 0 });
        if (failFirstSave) { failFirstSave = false; return route.abort('failed'); }
        Object.assign(snapshot.watches[0], { requestedMinutes: 60, scheduleRevision: 1 });
        return route.fulfill({ json: { status: 'success', value: null } });
      }
      return route.fulfill({ body: '' });
    });
    await context.addInitScript(() => {
      window.__internal_ClerkUICtor = {};
      const session = id => id ? { id, getToken: async () => id } : null;
      window.Clerk = { session: session(localStorage.qaUser || null), async load() {},
        addListener(fn) { this.listener = fn; },
        mountSignIn(node, opts) { this.returnTo = opts.forceRedirectUrl; node.textContent = 'Sign in'; },
        unmountSignIn(node) { node.replaceChildren(); },
        change(id) { localStorage.qaUser = id || ''; this.session = session(id); this.listener({ session: this.session }); },
        async signOut() { this.change(null); },
      };
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(localFile, { waitUntil: 'commit' });
    await page.waitForURL(url);
    await page.getByText('Sign in', { exact: true }).waitFor();
    await page.goto(localFile + '?watch=opaque-first&preview=1#local', { waitUntil: 'commit' });
    await page.waitForURL(url + '?watch=opaque-first');
    await page.getByText('Sign in', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => Clerk.returnTo), url + '?watch=opaque-first');
    assert.equal(await page.locator('#dashboard').isHidden(), true);
    assert.doesNotMatch(await page.locator('body').innerText(), /Garden|Orchard/);
    await page.evaluate(() => Clerk.change('other'));
    await page.getByText(/This account does not have access/).waitFor();
    assert.equal(await page.locator('.watch').count(), 0);
    await page.evaluate(() => Clerk.change('member'));
    await page.getByText('Tables available', { exact: true }).waitFor();
    assert.equal(await page.locator('.watch').count(), 1);
    await page.getByRole('button', { name: 'Hourly', exact: true }).click();
    await page.getByRole('button', { name: 'Retry save' }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Retry save' }).click();
    await page.getByText(/waiting for the scheduler/).waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Hourly', pressed: true }).waitFor();
    await page.getByRole('link', { name: 'All watches' }).click();
    await page.getByRole('link', { name: 'Orchard Kitchen', exact: true }).waitFor();
    assert.equal(await page.locator('.watch').count(), 2);
    await page.getByText('Check incomplete', { exact: true }).waitFor();
    assert.match(await page.locator('.previous').innerText(), /Last confirmed/);
    const book = new URL(await page.locator('.book').first().getAttribute('href'));
    assert.equal(book.searchParams.get('dateTime'), '2031-05-24T18:30');
    assert.equal(book.searchParams.get('partySize'), '2');
    await page.getByRole('link', { name: 'Orchard Kitchen', exact: true }).click();
    const shared = page.url();
    assert.equal(shared, url + '?watch=opaque-second');
    await page.reload();
    await page.getByRole('heading', { name: 'Orchard Kitchen' }).waitFor();
    const fresh = await context.newPage();
    await fresh.goto(shared);
    await fresh.getByRole('heading', { name: 'Orchard Kitchen' }).waitFor();
    assert.equal(await fresh.locator('.watch').count(), 1);
    assert.equal(await fresh.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await fresh.close();
    await page.goBack();
    await page.getByRole('link', { name: 'Garden Dining', exact: true }).waitFor();
    await page.goForward();
    await page.getByRole('heading', { name: 'Orchard Kitchen' }).waitFor();
    let release;
    delay = new Promise(resolve => { release = resolve; });
    const waiting = new Promise(resolve => { started = resolve; });
    await page.getByRole('button', { name: 'Refresh status' }).click();
    await waiting;
    await page.getByRole('button', { name: 'Sign out' }).click();
    release();
    await page.getByText('Sign in', { exact: true }).waitFor();
    assert.equal(await page.locator('#dashboard').isHidden(), true);
    assert.doesNotMatch(await page.locator('body').textContent(), /Garden Dining|Orchard Kitchen/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
