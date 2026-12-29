const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const origin = 'https://www.john-ta.com/tools/packing/';
const token = 'a'.repeat(64);

function owner(t, manageShare) {
  const { window } = new JSDOM(source('index.html'), { url: origin, runScripts: 'outside-only' });
  t.after(() => window.close());
  const $ = selector => window.document.querySelector(selector);
  const dialog = $('#share-dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')); };
  dialog.getBoundingClientRect = () => ({ left: 20, top: 20, right: 300, bottom: 450 });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.eval(source('sharing.js'));
  window.eval(source('app.js'));
  window.PackingApp.open({ state: null, saveState() {}, sharedTripIds: [], manageShare });
  return { window, $, dialog };
}

test('only a trip offers sharing, opening is private, and copy, reopen and stop use the same link', async t => {
  let link, tripId, copied;
  const calls = [];
  const { window, $, dialog } = owner(t, async (action, args) => {
    calls.push(action);
    tripId ||= args.tripId;
    assert.equal(args.tripId, tripId);
    if (action === 'createShare') link = args.token;
    if (action === 'revokeShare') { assert.equal(args.token, link); link = null; }
    return link;
  });
  window.navigator.clipboard = { writeText: async value => { copied = value; } };
  assert.equal($('.share-trip'), null);
  $('#edit-default').click();
  assert.equal($('.share-trip'), null);
  $('#add-trip').click();
  $('.share-trip').click();
  await settle();
  assert.deepEqual(calls, ['getShare']);
  assert.equal($('#share-create').hidden, false);
  $('#share-create').click();
  await settle();
  assert.match(link, /^[a-f0-9]{64}$/);
  assert.equal($('.share-trip').textContent, 'Shared');
  $('#share-copy').click();
  await settle();
  assert.equal(copied, origin + 'shared/#' + link);
  $('#share-close').click();
  assert.equal(dialog.open, false);
  assert.equal($('#share-url').value, '');
  $('.share-trip').click();
  await settle();
  assert.equal($('#share-url').value, copied);
  window.navigator.clipboard = undefined;
  $('#share-copy').click();
  await settle();
  assert.equal($('#share-url').selectionEnd, copied.length);
  $('#share-revoke').click();
  await settle();
  assert.deepEqual(calls, ['getShare', 'createShare', 'getShare', 'revokeShare']);
  assert.equal($('#share-url').value, '');
  assert.equal($('#share-controls').hidden, true);
  assert.equal($('.share-trip').textContent, 'Share');
});

test('inside clicks and drags stay open, backdrop dismisses, lock clears secrets even with a late response', async t => {
  let resolve;
  const { window, $, dialog } = owner(t, () => new Promise(done => { resolve = done; }));
  $('#add-trip').click();
  $('.share-trip').click();
  const pointer = (type, position) => dialog.dispatchEvent(new window.MouseEvent(type, { clientX: position, clientY: position }));
  pointer('pointerdown', 100); pointer('click', 100);
  assert.equal(dialog.open, true);
  pointer('pointerdown', 100); pointer('click', 0);
  assert.equal(dialog.open, true);
  pointer('pointerdown', 0); pointer('click', 0);
  assert.equal(dialog.open, false);
  resolve(token);
  await settle();
  assert.equal($('#share-url').value, '');
  $('.share-trip').click();
  window.PackingApp.lock();
  resolve(token);
  await settle();
  assert.equal(dialog.open, false);
  assert.equal($('#share-name').textContent, '');
  assert.equal($('#share-url').value, '');
  assert.equal($('.share-trip'), null);
});

function guest(t, hash, fetch) {
  const { window } = new JSDOM(source('shared/index.html'), { url: origin + 'shared/#' + hash, runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => window.close());
  window.fetch = fetch;
  let poll;
  window.setTimeout = fn => { poll = fn; };
  window.eval(source('shared/app.js'));
  return { window, $: selector => window.document.querySelector(selector), refresh: () => poll() };
}

test('guest page sends only the header, renders text safely, filters locally and clears on revocation', async t => {
  const data = { name: 'Synthetic trip', sections: [{ name: 'Things', items: [
    { label: '<img src=private>', packed: true }, { label: 'Boots', packed: false },
  ] }] };
  const calls = [];
  let revoked = false;
  const { window, $, refresh } = guest(t, token, async (url, options) => {
    calls.push({ url, options });
    return revoked ? { status: 404 } : { status: 200, ok: true, json: async () => structuredClone(data) };
  });
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://rapid-shark-565.convex.site/packing-share');
  assert.equal(calls[0].options.headers['X-Packing-Token'], token);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal($('script[src*="clerk"],script[src*="analytics"],img,input:enabled'), null);
  assert.equal($('#name').textContent, data.name);
  assert.equal($('#count').textContent, '1 of 2 packed');
  assert.equal($('li span').textContent, data.sections[0].items[0].label);
  $('#remaining').click();
  assert.equal(window.document.querySelectorAll('li').length, 1);
  assert.equal($('li span').textContent, 'Boots');
  assert.equal(calls.length, 1);
  data.sections[0].items[1].packed = true;
  await refresh();
  assert.match($('#sections').textContent, /Everything is packed/);
  revoked = true;
  await refresh();
  assert.equal($('#list').hidden, true);
  assert.equal($('#name').textContent, '');
  assert.equal($('#sections').textContent, '');
  assert.match($('#status').textContent, /no longer shared/);
});

test('a malformed guest link makes no requests, and a changed fragment discards any previous result', async t => {
  let resolve, count = 0;
  const { window, $ } = guest(t, 'invalid', () => { count++; return new Promise(done => { resolve = done; }); });
  assert.equal(count, 0);
  window.history.replaceState(null, '', '#' + token);
  window.dispatchEvent(new window.Event('hashchange'));
  assert.equal(count, 1);
  window.history.replaceState(null, '', '#gone');
  window.dispatchEvent(new window.Event('hashchange'));
  resolve({ ok: true, json: async () => ({ name: 'old trip', sections: [] }) });
  await settle();
  assert.equal($('#list').hidden, true);
  assert.equal($('#name').textContent, '');
});
