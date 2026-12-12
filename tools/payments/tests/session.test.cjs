const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const account = { _id: 'example', data: { name: 'Sample account', owner: 'A', bank: 'B' } };
const values = {
  'cardPayments:dashboard': { accounts: [], logs: [], files: [] },
  'paymentCheckins:accounts': [],
  'paymentQuestions:list': [],
  'bankArchive:account': { account, transactions: [], statements: [] },
  'bankArchive:accounts': [account],
  'statements:list': [],
  'rent:verify': {email: 'user@example.test'},
  'rentDrafts:get': null,
  'rent:dashboard': {item: null, months: [], payments: []},
  'rent:ledger': {months: [], payments: []},
  'rentRecords:overview': {files: [], bills: [], marks: []},
};

async function open(t, route, overrides = {}) {
  const dir = 'tools/' + route.split(/[?#]/)[0];
  const { window: w } = new JSDOM(read(dir + 'index.html'), {
    url: 'https://example.test/tools/' + route, runScripts: 'outside-only', pretendToBeVisual: true,
  });
  t.after(() => w.close());
  w.matchMedia = () => ({matches: false, addEventListener() {}});
  w.HTMLDialogElement.prototype.close = function() { this.open = false; };
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  // Rent has no saved local draft on this device.
  w.indexedDB = {open() {
    const request = {result: {transaction() {
      const tx = {objectStore: () => ({get: () => ({result: null})})};
      queueMicrotask(() => tx.oncomplete());
      return tx;
    }}};
    queueMicrotask(() => request.onsuccess());
    return request;
  }};
  const listeners = [];
  let release, firstRequest, tokens = 0, clerkLoads = 0;
  const pending = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { firstRequest = resolve; });
  const token = 'sample.' + btoa(JSON.stringify({aud: 'convex'})) + '.mock';
  w.Clerk = {
    session: {id: 'test', getToken: async () => { tokens++; return token; }},
    load: async () => { clerkLoads++; }, addListener(fn) { listeners.push(fn); },
    mountSignIn(node) { node.textContent = 'Sign in'; }, unmountSignIn() {},
  };
  // A returning session starts without loading the sign-in widget.
  const append = w.document.head.append.bind(w.document.head);
  w.document.head.append = node => {
    append(node);
    if (node.tagName === 'SCRIPT') queueMicrotask(() => {
      if (node.src.endsWith('/ui.browser.js')) w.__internal_ClerkUICtor = {};
      node.dispatchEvent(new w.Event('load'));
    });
  };
  const calls = [];
  w.fetch = async (url, options) => {
    const {path, args} = JSON.parse(options.body);
    calls.push({path, args, auth: options.headers.Authorization, url});
    firstRequest();
    const denied = await pending;
    return {ok: true, json: async () => denied
      ? {status:'error', errorMessage:'This account is not authorized.'}
      : {status:'success', value: overrides[path] ?? values[path]}};
  };
  for (const script of w.document.querySelectorAll('script[src]')) {
    const url = new URL(script.src);
    if (url.host !== w.location.host || /\/(analytics|pdf-viewer)\.js$/.test(url.pathname)) continue;
    Object.defineProperty(w.document, 'currentScript', {configurable: true, value: script});
    w.eval(read(url.pathname));
  }
  delete w.document.currentScript;
  await started;
  await tick();
  return {
    w, calls, token, tokens, clerkLoads, release, logout: () => {
      w.Clerk.session = null;
      return Promise.all(listeners.map(listener => listener({session: null})));
    },
    get: id => w.document.getElementById(id),
  };
}

test('statement review links do not initialize Clerk or send owner credentials', {timeout:3000}, async t => {
  const {calls, tokens, clerkLoads, get, release} = await open(t, 'payments/statements/#' + 'a'.repeat(43));
  assert.equal(clerkLoads, 0);
  assert.equal(tokens, 0);
  assert.deepEqual(calls.map(c => [c.path, c.auth]), [['statements:review', undefined]]);
  assert.ok(get('manager').hidden);
  release(true);
  await tick();
});

test('Rent opens the requested payment with the saved ledger draft and no duplicate reads', {timeout:3000}, async t => {
  const month = '2026-11';
  const config = {
    rentCents: 600000, loftCents: 30000, bathroomCents: 10000,
    people: ['A','B','C'].map(name => ({name,room:100,closet:20,creditCents:10000})),
  };
  const item = {month, config, parkingCents:0, note:'', version:1};
  const draft = {sheet:{drafts:[[month, {p0:'12.34'}]]}};
  const {get, calls, release, logout} = await open(t, 'rent/?month=' + month + '&view=entry&payer=0', {
    'rent:dashboard': {item, months: [{month}], payments: []},
    'rent:ledger': {months: [item], payments: []},
    'rentDrafts:get': {value:JSON.stringify(draft), version:1},
  });
  release();
  await tick();
  assert.equal(calls.length, 5);
  assert.equal(calls.find(c => c.path === 'rent:dashboard').args.month, month);
  assert.ok(get('rent-capture').open, get('gate-message').textContent);
  assert.equal(get('capture-amount').value, '12.34');
  await logout();
  assert.ok(get('app').hidden);
  assert.equal(get('rent-capture').open, false);
  assert.equal(get('capture-amount'), null);
});

test('changing the Payments month before the initial response opens only the current month', {timeout:3000}, async t => {
  const {w, get, calls, release} = await open(t, 'payments/?month=2026-11');
  w.history.replaceState({}, '', '?month=2026-12&review=midmonth');
  w.dispatchEvent(new w.Event('popstate'));
  release();
  await tick();
  assert.deepEqual(calls.filter(c => c.path === 'cardPayments:dashboard').map(c => c.args.month), ['2026-11', '2026-12']);
  assert.equal(get('app').hidden, false);
  assert.ok(get('app').classList.contains('midmonth-mode'));
});

test('Rent never reopens a payment after sign-out during a route change', {timeout:3000}, async t => {
  const {w, get, release, logout} = await open(t, 'rent/?month=2026-11');
  release();
  await tick();
  let resume;
  const fetch = w.fetch, pause = new Promise(resolve => { resume = resolve; });
  w.fetch = async (...args) => { await pause; return fetch(...args); };
  w.RentRoute.go({month:'2026-12', view:'entry', payer:'0'});
  await tick();
  await logout();
  resume();
  await tick();
  assert.ok(get('app').hidden);
  assert.equal(get('rent-capture').open, false);
});

for (const [route, reads] of [
  ['payments/', ['cardPayments:dashboard', 'paymentCheckins:accounts']],
  ['payment/questions/', ['paymentQuestions:list']],
  ['payments/banks/?account=example', ['bankArchive:account']],
  ['payments/statements/', ['statements:list']],
  ['rent/', ['rent:verify', 'rentDrafts:get', 'rent:dashboard', 'rent:ledger', 'rentRecords:overview']],
]) {
  test(route + ' starts every required read before the first response and opens once', {timeout:3000}, async t => {
    const {w, calls, token, tokens, clerkLoads, release, get} = await open(t, route);
    assert.equal(clerkLoads, 1);
    assert.equal(w.__internal_ClerkUICtor, undefined);
    assert.equal(tokens, 1);
    assert.deepEqual(calls.map(c => c.path).sort(), reads.sort());
    assert.ok(calls.every(c => c.auth === 'Bearer ' + token && c.url.endsWith('/api/query')));
    if (get('app')) assert.ok(get('app').hidden);
    release();
    await tick();
    assert.equal(calls.length, reads.length);
    if (get('app')) assert.equal(get('app').hidden, false, get('gate-message').textContent);
    else assert.equal(get('status').textContent, 'No statements imported yet.');
    if (route.includes('banks/')) {
      assert.match(get('content').textContent, /Sample account/);
      w.history.pushState({}, '', '/tools/payments/banks/');
      w.dispatchEvent(new w.Event('popstate'));
      await tick();
      assert.equal(calls.at(-1).path, 'bankArchive:accounts');
      assert.equal(w.document.querySelector('.account-card h3').textContent, 'Sample account');
    }
  });

  test(route + ' ignores responses after sign-out', {timeout:3000}, async t => {
    const {get, logout, release} = await open(t, route);
    await logout();
    release();
    await tick();
    if (get('app')) assert.ok(get('app').hidden);
    else assert.match(get('status').textContent, /Sign in/);
    assert.equal(get('sign-in').textContent, 'Sign in');
  });

  test(route + ' keeps private content hidden when the initial read is denied', {timeout:3000}, async t => {
    const {get, release} = await open(t, route);
    release(true);
    await tick();
    if (get('app')) {
      assert.ok(get('app').hidden);
      assert.equal(get('gate').hidden, false);
      assert.match(get('gate-message').textContent, /access/);
    } else {
      assert.equal(get('statement-list').children.length, 0);
      assert.match(get('status').textContent, /approved/);
    }
  });
}
