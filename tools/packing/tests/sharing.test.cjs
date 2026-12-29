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
    if (action === 'createShare') { assert.equal(args.editable, true); link = args.token; }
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

function guest(t, hash, fetch, setup = () => {}) {
  const { window } = new JSDOM(source('shared/index.html'), { url: origin + 'shared/#' + hash, runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => window.close());
  window.fetch = fetch;
  const dialog = window.document.getElementById('editor');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  window.confirm = () => true;
  setup(window);
  let poll;
  window.setTimeout = fn => { poll = fn; };
  window.eval(source('shared/app.js'));
  const ready = new Promise(resolve => {
    const observer = new window.MutationObserver(() => {
      if (!window.document.getElementById('list').hidden || !window.document.getElementById('retry').hidden) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(window.document.body, { subtree: true, attributes: true });
  });
  return { window, $: selector => window.document.querySelector(selector), refresh: () => poll(), ready };
}

test('guest page sends only the header, renders text safely, filters locally and clears on revocation', async t => {
  const data = { name: 'Synthetic trip', sections: [{ name: 'Things', items: [
    { label: '<img src=private>', packed: true }, { label: 'Boots', packed: false },
  ] }] };
  const calls = [];
  let revoked = false;
  const { window, $, refresh, ready } = guest(t, token, async (url, options) => {
    calls.push({ url, options });
    return revoked ? { status: 404 } : { status: 200, ok: true, json: async () => structuredClone(data) };
  });
  await ready;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://rapid-shark-565.convex.site/packing-share');
  assert.equal(calls[0].options.headers['X-Packing-Token'], token);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal($('script[src*="clerk"],script[src*="analytics"],img'), null);
  assert.equal($('#sections input:enabled, .edit, .add'), null);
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

test('the owner can upgrade an existing link in place or switch it back to view only', async t => {
  let editable = false;
  const { $ } = owner(t, async (action, args) => {
    if (action === 'getShare') assert.equal(args.details, true);
    else {
      assert.equal(action, 'setShareEditing');
      assert.equal(args.token, token);
      editable = args.editable;
    }
    return { token, editable };
  });
  $('#add-trip').click();
  $('.share-trip').click();
  await settle();
  const original = $('#share-url').value;
  assert.equal($('#share-editing').textContent, 'Allow editing');
  $('#share-editing').click();
  await settle();
  assert.equal(editable, true);
  assert.equal($('#share-url').value, original);
  assert.equal($('#share-editing').textContent, 'Switch to view only');
  $('#share-editing').click();
  await settle();
  assert.equal(editable, false);
});

const shared = () => ({ name: 'Trip', editable: true, sections: [{ name: 'Gear', id: 's', items: [
  { id: '1', label: 'Hat', packed: true }, { id: '2', label: 'Socks', packed: false },
] }] });
const ok = data => ({ ok: true, json: async () => structuredClone(data) });

test('guest actions update the shared checklist, including adding to empty sections', async t => {
  const data = shared(), writes = [], items = data.sections[0].items;
  const { $, ready, refresh } = guest(t, token, async (_, options) => {
    if (options.method === 'POST') {
      assert.equal(options.headers['X-Packing-Token'], token);
      const change = JSON.parse(options.body);
      writes.push(change);
      if (change.action === 'check') items[0].packed = change.packed;
      if (change.action === 'rename') items[0].label = change.label;
      if (change.action === 'remove') items.shift();
      if (change.action === 'add') items.push({ id: '3', label: change.label, packed: false });
    }
    return ok(data);
  });
  await ready;
  assert.equal($('#count').textContent, '1 of 2 packed');
  $('li span').click();
  assert.equal($('#count').textContent, '0 of 2 packed');
  await settle();
  assert.deepEqual(writes[0], { action: 'check', sectionId: 's', itemId: '1', previous: 'Hat', packed: false });
  $('.edit').click();
  $('#item-name').value = 'Cap';
  $('#save').click();
  await settle();
  assert.equal($('li span').textContent, 'Cap');
  $('.edit').click();
  $('#remove').click();
  await settle();
  assert.equal($('li span').textContent, 'Socks');
  items.length = 0;
  await refresh();
  $('.add').click();
  $('#item-name').value = '  Glasses ';
  $('#save').click();
  await settle();
  assert.deepEqual(writes.at(-1), { action: 'add', sectionId: 's', label: 'Glasses' });
  assert.equal($('li span').textContent, 'Glasses');
  data.editable = false;
  await refresh();
  assert.equal($('li input').disabled, true);
  assert.equal($('.edit, .add'), null);
});

test('rapid checks serialize, preserve progress and clear private content on revocation', async t => {
  const data = shared(), writes = [];
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const { $, ready } = guest(t, token, async (_, options) => {
    if (!options.body) return ok(data);
    writes.push(JSON.parse(options.body));
    if (writes.length === 1) {
      await delayed;
      data.sections[0].items[0].packed = false;
      return ok(data);
    }
    return { status: 404 };
  });
  await ready;
  $('li input').click();
  $('li:last-child input').click();
  assert.equal(writes.length, 1);
  assert.equal($('#count').textContent, '1 of 2 packed');
  release();
  await settle();
  assert.equal(writes.length, 2);
  assert.equal($('#list').hidden, true);
  assert.equal($('#sections').textContent, '');
  assert.equal($('#item-name').value, '');
});

test('stale edits reload the shared list and failed saves roll back optimistic checks', async t => {
  const data = shared();
  let stale = false;
  const { $, ready } = guest(t, token, async (_, options) => {
    if (!options.body) return ok(data);
    if (!stale) throw Error('offline');
    data.sections[0].items[0].label = 'New name';
    return { status: 409 };
  });
  await ready;
  $('li input').click();
  await settle();
  assert.equal($('li input').checked, true);
  assert.match($('#status').textContent, /confirm/);
  stale = true;
  $('.edit').click();
  $('#item-name').value = 'Old edit';
  $('#save').click();
  await settle();
  assert.equal($('li span').textContent, 'New name');
  assert.match($('#status').textContent, /changed/);
});

test('owner background updates keep unfinished add text and reflect guest progress', t => {
  const { $, window } = owner(t);
  const state = { version: 1, template: [], activeId: 'id', trips: [{ ...shared(), id: 'id' }] };
  window.PackingApp.open({ state, saveState() {} });
  const input = $('.add-item input');
  input.value = 'Partially typed';
  input.focus();
  state.trips[0].sections[0].items[1].packed = true;
  assert.equal(window.PackingApp.sync(state), true);
  assert.equal($('.add-item input').value, 'Partially typed');
  assert.equal(window.document.activeElement, $('.add-item input'));
  assert.equal($('#progress-text').textContent, '2 of 2 done');
});

for (const width of [375, 1280]) {
  test('guest edit dialog retains drafts and handles backdrop, drag, Escape and focus at ' + width + 'px', async t => {
    const { window, $, ready } = guest(t, token, async () => ok(shared()));
    await ready;
    window.innerWidth = width;
    const dialog = $('#editor');
    const left = Math.max(15, (width - 360) / 2);
    dialog.getBoundingClientRect = () => ({ left, right: width - left, top: 50, bottom: 250 });
    const pointer = (type, x) => dialog.dispatchEvent(new window.MouseEvent(type, { clientX: x, clientY: 100 }));
    $('.edit').click();
    pointer('pointerdown', width / 2); pointer('click', width / 2);
    assert.equal(dialog.open, true);
    pointer('pointerdown', width / 2); pointer('click', 0);
    assert.equal(dialog.open, true);
    $('#item-name').value = 'Draft';
    window.confirm = () => false;
    pointer('pointerdown', 0); pointer('click', 0);
    $('#cancel').click();
    dialog.dispatchEvent(new window.Event('cancel'));
    assert.equal(dialog.open, true);
    assert.equal($('#item-name').value, 'Draft');
    window.confirm = () => true;
    pointer('pointerdown', 0); pointer('click', 0);
    assert.equal(dialog.open, false);
    assert.equal(window.document.activeElement, $('.edit'));
    $('.add').click();
    dialog.dispatchEvent(new window.Event('cancel'));
    assert.equal(dialog.open, false);
    assert.equal(window.document.activeElement, $('.add'));
  });
}

test('old backend keeps view-only sharing and permits editing once upgraded without a page reload', async t => {
  let legacy = true;
  const { $, dialog } = owner(t, async (action, args) => {
    assert.equal(action, 'getShare');
    if (legacy && args.details) throw Error('Unexpected field');
    return legacy ? token : { token, editable: false };
  });
  $('#add-trip').click();
  $('.share-trip').click();
  await settle();
  assert.equal($('#share-url').value, origin + 'shared/#' + token);
  assert.equal($('#share-editing').hidden, true);
  assert.match($('#share-status').textContent, /can view/);
  dialog.close();
  legacy = false;
  $('.share-trip').click();
  await settle();
  assert.equal($('#share-editing').hidden, false);
  assert.equal($('#share-editing').textContent, 'Allow editing');
});
