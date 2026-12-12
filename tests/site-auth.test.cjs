const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const source = read('assets/js/site-auth.js');
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(t, html = '<section data-session-opening="My tool"></section>') {
  const { window } = new JSDOM(html, {
    url: 'https://www.john-ta.com/tools/packing/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const listeners = new Set(), script = () => window.document.querySelector('script[src*="ui.browser"]');
  const session = { id: 'one' };
  const clerk = {
    session, async load(options) { this.options = options; this.loads = (this.loads || 0) + 1; },
    addListener(callback) { listeners.add(callback); callback({ session: this.session }); },
    signOut() { this.session = null; for (const fn of listeners) fn({ session: null }); },
  };
  window.Clerk = clerk;
  window.eval(source);
  return { window, clerk, script, auth: window.SiteAuth, gate: window.document.querySelector('section') };
}

test('a returning session shares one handshake and never needs the sign-in bundle', async t => {
  const { window, auth, clerk, script } = setup(t);
  const first = auth.load(), second = auth.load();
  assert.equal(first, second);
  assert.equal(await first, clerk);
  assert.equal(clerk.loads, 1);
  assert.equal(typeof clerk.options.ui.ClerkUI.then, 'function');
  assert.equal(script(), null);
  assert.equal(window.sessionStorage.length + window.localStorage.length, 0);
  assert.equal(window.document.cookie, '');
});

test('slow sign-out UI does not block clearing an account or release outstanding private reads', async t => {
  const { window, auth, clerk, script, gate } = setup(t);
  let release, current;
  const pending = new Promise(resolve => { release = resolve; });
  const connected = auth.connect(({ session }) => {
    current = session;
    if (session) return pending;
  });
  await tick();
  assert.equal(current, clerk.session);
  assert.ok(gate.hasAttribute('data-session-opening'));
  assert.equal(script(), null);
  clerk.signOut();
  assert.equal(current, null);
  assert.ok(!gate.hasAttribute('data-session-opening'));
  const ctor = window.__internal_ClerkUICtor = class UI {};
  script().dispatchEvent(new window.Event('load'));
  assert.equal(await clerk.options.ui.ClerkUI, ctor);
  release();
  await connected;
});

test('signed-out startup waits for the widget, preserves options and handles load failures', async t => {
  const { window, auth, clerk, script, gate } = setup(t);
  clerk.session = null;
  let mounted = false;
  const localization = { signIn: { start: { title: 'Welcome' } } };
  const started = auth.connect(() => { mounted = true; }, { localization });
  await tick();
  assert.equal(clerk.options.localization, localization);
  assert.equal(mounted, false);
  script().dispatchEvent(new window.Event('error'));
  await assert.rejects(started, /components could not load/);
  assert.equal(mounted, false);
  assert.equal(gate.hasAttribute('data-session-opening'), false);
  const retry = auth.connect(() => { mounted = true; });
  await tick();
  window.__internal_ClerkUICtor = class UI {};
  script().dispatchEvent(new window.Event('load'));
  await retry;
  assert.equal(mounted, true);
});

test('a late core script is awaited without polling or a second download', async t => {
  const { window, clerk, auth, script } = setup(t, '<script data-clerk-publishable-key="test" src="/mock.js"></script>');
  delete window.Clerk;
  const ready = auth.load();
  assert.equal(window.document.scripts.length, 1);
  window.Clerk = clerk;
  window.document.scripts[0].dispatchEvent(new window.Event('load'));
  await ready;
  assert.equal(clerk.loads, 1);
  assert.equal(script(), null);
});

test('a core failure before the helper starts can be retried without a timeout', async t => {
  const { window, auth, clerk } = setup(t, '<script data-clerk-publishable-key="test" src="/mock.js"></script>');
  delete window.Clerk;
  await tick();
  await assert.rejects(auth.load(), /components could not load/);
  const retry = auth.load();
  const core = window.document.querySelector('script[data-clerk-publishable-key]');
  assert.match(core.src, /clerk\.browser\.js$/);
  window.Clerk = clerk;
  core.dispatchEvent(new window.Event('load'));
  assert.equal(await retry, clerk);
  assert.equal(clerk.loads, 1);
});

for (const fresh of [false, true]) {
  test(fresh ? 'a new Launches workspace seeds its channels once' : 'returning to Launches needs only one authorized read', async t => {
    const { window, clerk } = setup(t, read('tools/launches/index.html'));
    const calls = [], opened = [];
    const payload = Buffer.from(JSON.stringify({ aud: 'convex' })).toString('base64url');
    const token = 'mock.' + payload + '.mock';
    clerk.session.getToken = async () => token;
    window.LaunchApp = { lock() {}, open({ workspace }) { opened.push(workspace); } };
    window.fetch = async (url, request) => {
      assert.equal(request.headers.Authorization, 'Bearer ' + token);
      const { path } = JSON.parse(request.body);
      calls.push(path);
      const channels = fresh && calls.length === 1 ? [] : [{ key: 'email', version: 1 }];
      return { ok: true, json: async () => ({ status: 'success', value: { channels, launches: [] } }) };
    };
    window.eval(read('tools/launches/auth.js'));
    await tick();
    assert.deepEqual(calls, fresh ? ['nextcardLaunches:workspace', 'nextcardLaunches:initialize', 'nextcardLaunches:workspace'] : ['nextcardLaunches:workspace']);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].channels.length, 1);
    assert.equal(window.document.querySelector('#app').hidden, false);
  });
}

test('the headless tracker does not pull in a widget even with no active session', async t => {
  const { auth, clerk, script } = setup(t);
  clerk.session = null;
  await auth.load({ runtimeEnvironment: 'headless' });
  assert.equal(clerk.options.ui, undefined);
  assert.equal(script(), null);
});

test('the shared helper precedes the app across all Clerk pages, including the built diary', () => {
  const pages = [
    'login', 'burgery', 'games/corgi-days', 'lost-lands-2026-lineup', 'tradeington',
    'war-room-06122026', 'war-room-06152026', 'war-room-10012026',
    ...['1on1s', 'access', 'andrew', 'costco', 'dining', 'facebook-group-members', 'jobs',
      'launches', 'monitoring', 'packing', 'payment/questions', 'payments', 'payments/banks',
      'payments/statements', 'pdp-approvals', 'rally', 'rally/collection', 'rent', 'seo',
      'sleep', 'standups', 'tranquil-connect'].map(name => 'tools/' + name),
  ];
  for (const page of pages) {
    const html = read(page + '/index.html');
    assert.equal(html.match(/\/assets\/js\/site-auth\.js/g)?.length, 1, page);
    assert.doesNotMatch(html, /ui\.browser\.js/, page);
    const boot = html.indexOf('/assets/js/site-auth.js');
    assert.ok(boot < html.indexOf('</head>'), page);
    assert.ok(boot < html.search(/src="[^"]*(?:\bapp\.js|\/auth\.js|controller\.js|account\.mjs|collection\/assets\/index-)/), page);
    if (html.includes('data-session-opening')) assert.match(html, /session-opening\.css/, page);
  }
  assert.doesNotMatch(read('tools/payment/questions/shared/index.html'), /site-auth|clerk\.|analytics\.js/i);
});
