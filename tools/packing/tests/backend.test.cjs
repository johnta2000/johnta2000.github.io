const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '../../..');
const owner = { email: 'johnta2018@gmail.com', issuer: 'https://clerk.john-ta.com', emailVerified: true };
const backend = esbuild.build({
  stdin: {
    contents: "export * from './convex/packing'; export { view } from './convex/packingShareHttp';",
    resolveDir: root,
  }, bundle: true, write: false, platform: 'node', format: 'cjs',
  plugins: [{ name: 'test-handlers', setup(build) {
    build.onResolve({ filter: /\.\/_generated\/server$/ }, () => ({ path: 'server', namespace: 'test' }));
    build.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const query=x=>x; export const mutation=x=>x; export const internalQuery=x=>x; export const internalMutation=x=>x; export const httpAction=x=>x;' }));
  } }],
}).then(result => {
  const module = { exports: {} };
  vm.runInNewContext(result.outputFiles[0].text, { module, exports: module.exports, require, console, Response, crypto: require("node:crypto").webcrypto });
  return module.exports;
});

function context(identity = owner, records = []) {
  const rows = structuredClone(records), links = [];
  const table = name => name === "packingShares" ? links : rows;
  let touched = 0, nextId = 0;
  return {
    rows, get touched() { return touched; },
    auth: { getUserIdentity: async () => identity },
    db: {
      query(name) {
        touched++;
        let found = table(name);
        return {
          withIndex(_, fn) {
            fn({ eq(key, value) { found = found.filter(record => record[key] === value); return this; } });
            return this;
          },
          async unique() { assert.ok(found.length <= 1); return found[0] || null; },
          async collect() { return found; },
        };
      },
      async patch(id, fields) { Object.assign([...rows, ...links].find(row => row._id === id), structuredClone(fields)); },
      async insert(name, fields) { table(name).push({ _id: name + nextId++, ...structuredClone(fields) }); },
      async delete(id) { const i = links.findIndex(link => link._id === id); assert.ok(i >= 0); links.splice(i, 1); },
    },
  };
}
const state = () => ({ version: 1, template: [{ id: 'template', name: 'Essentials', items: [{ id: 'template-wallet', label: 'Wallet', packed: false }] }], trips: [{ id: 'trip', name: 'Test trip', sections: [{ id: 'trip-section', name: 'Essentials', items: [{ id: 'trip-wallet', label: 'Wallet', packed: true }] }] }], activeId: 'trip' });

test('every owner endpoint denies signed-out, other accounts, false verification, and other issuers before reading data', async () => {
  const api = await backend;
  for (const identity of [null, { ...owner, email: 'someone@example.com' }, { ...owner, emailVerified: false }, { ...owner, emailVerified: 'true' }, { ...owner, issuer: 'https://other.example.com' }, { ...owner, email: undefined }]) {
    for (const [name, args] of [['verify', {}], ['read', {}], ['save', { state: state(), expectedVersion: 0 }], ['getShare', {}], ['setShareEditing', {}], ['createShare', {}], ['revokeShare', {}]]) {
      const ctx = context(identity);
      await assert.rejects(api[name].handler(ctx, args), /not authorized/);
      assert.equal(ctx.touched, 0);
    }
  }
});

test('the verified site owner and the pinned Clerk email-code flow are accepted', async () => {
  const api = await backend;
  for (const identity of [owner, { ...owner, emailVerified: undefined }, { ...owner, email: ' JohnTa2018@Gmail.com ' }]) {
    assert.equal((await api.verify.handler(context(identity), {})).email, owner.email);
  }
});

test('reads are private and do not create a workspace', async () => {
  const api = await backend;
  const ctx = context(owner, [{ _id: 'other', owner: 'other@example.com', state: state(), version: 20 }]);
  const result = await api.read.handler(ctx, {});
  assert.equal(result.state, null); assert.equal(result.version, 0); assert.equal(ctx.rows.length, 1);
});

test('saving and reloading preserve items, checkmarks, and versions', async () => {
  const api = await backend, ctx = context();
  assert.equal((await api.save.handler(ctx, { state: state(), expectedVersion: 0 })).version, 1);
  const result = await api.read.handler(ctx, {});
  assert.equal(result.version, 1);
  assert.equal(JSON.stringify(result.state), JSON.stringify(state()));
  const updated = state(); updated.trips[0].name = 'Renamed';
  assert.equal((await api.save.handler(ctx, { state: updated, expectedVersion: 1 })).version, 2);
  assert.equal(ctx.rows.length, 1); assert.equal(ctx.rows[0].owner, owner.email);
});

test('stale saves cannot overwrite another device’s changes', async () => {
  const api = await backend, ctx = context();
  await api.save.handler(ctx, { state: state(), expectedVersion: 0 });
  const stale = state(); stale.trips[0].name = 'Stale';
  await assert.rejects(api.save.handler(ctx, { state: stale, expectedVersion: 0 }), /changed on another device/);
  assert.equal(ctx.rows[0].state.trips[0].name, 'Test trip');
});

test('invalid IDs, text, active trips, and versions are rejected', async () => {
  const api = await backend;
  const invalid = [state(), state(), state(), state()];
  invalid[0].trips[0].sections[0].items[0].id = 'template-wallet';
  invalid[1].trips[0].name = ' ';
  invalid[2].trips[0].sections[0].items[0].label = 'x'.repeat(151);
  invalid[3].activeId = 'missing';
  for (const value of invalid) {
    const ctx = context();
    await assert.rejects(api.save.handler(ctx, { state: value, expectedVersion: 0 }));
    assert.equal(ctx.rows.length, 0);
  }
  await assert.rejects(api.save.handler(context(), { state: state(), expectedVersion: -1 }), /Invalid checklist version/);
});

const link = { tripId: 'trip', token: 'a'.repeat(64), expectedVersion: 1 };
test('share links are opt-in, scoped to one saved trip and follow edits without exposing the workspace', async () => {
  const api = await backend, ctx = context(), draft = state();
  draft.trips.push({ id: 'second', name: 'Private trip', sections: [] });
  draft.activeId = 'second';
  await api.save.handler(ctx, { state: draft, expectedVersion: 0 });
  assert.equal(await api.sharedTrip.handler(ctx, link), null);
  assert.equal(await api.getShare.handler(ctx, link), null);
  for (const fields of [{ tripId: 'default' }, { tripId: 'missing' }, { token: 'short' }, { expectedVersion: 0 }]) {
    await assert.rejects(api.createShare.handler(ctx, { ...link, ...fields }));
  }
  assert.equal(await api.createShare.handler(ctx, link), link.token);
  assert.equal(await api.createShare.handler(ctx, { ...link, token: 'b'.repeat(64) }), link.token);
  assert.equal(await api.getShare.handler(ctx, link), link.token);
  assert.deepEqual(Array.from((await api.read.handler(ctx)).sharedTripIds), ['trip']);
  await assert.rejects(api.createShare.handler(ctx, { ...link, tripId: 'second' }));
  const guest = { db: ctx.db };
  const read = () => api.sharedTrip.handler(guest, { token: link.token });
  assert.deepEqual(structuredClone(await read()), {
    name: 'Test trip', sections: [{ name: 'Essentials', items: [{ label: 'Wallet', packed: true }] }],
  });
  draft.trips[0].sections[0].items[0].packed = false;
  draft.trips[0].name = 'New name';
  await api.save.handler(ctx, { state: draft, expectedVersion: 1 });
  assert.equal((await read()).name, 'New name');
  assert.equal((await read()).sections[0].items[0].packed, false);
  for (const token of ['', 'trip', 'a'.repeat(63), '1'.repeat(64)]) assert.equal(await api.sharedTrip.handler(guest, { token }), null);
});

test('revocation, link replacement and trip deletion cannot restore a previous link or affect a different trip', async () => {
  const api = await backend, ctx = context(), draft = state();
  draft.trips.push({ id: 'second', name: 'Second trip', sections: [] });
  await api.save.handler(ctx, { state: draft, expectedVersion: 0 });
  const second = { ...link, tripId: 'second', token: '2'.repeat(64) };
  const replacement = { ...link, token: '3'.repeat(64) };
  await api.createShare.handler(ctx, link);
  await api.createShare.handler(ctx, second);
  await api.revokeShare.handler(ctx, link);
  assert.equal(await api.createShare.handler(ctx, replacement), replacement.token);
  assert.equal(await api.sharedTrip.handler(ctx, link), null);
  await assert.rejects(api.revokeShare.handler(ctx, link));
  assert.equal((await api.sharedTrip.handler(ctx, replacement)).name, 'Test trip');
  await api.save.handler(ctx, { state: { ...draft, activeId: 'second', trips: draft.trips.slice(1) }, expectedVersion: 1 });
  await api.save.handler(ctx, { state: draft, expectedVersion: 2 });
  assert.equal(await api.sharedTrip.handler(ctx, replacement), null);
  assert.equal((await api.sharedTrip.handler(ctx, second)).name, 'Second trip');
});

test('guest HTTP access is scoped, uncached and only accepts a fragment token via its header', async () => {
  const api = await backend, ctx = context();
  await api.save.handler(ctx, { state: state(), expectedVersion: 0 });
  await api.createShare.handler(ctx, link);
  const http = { runQuery: (_, args) => api.sharedTrip.handler({ db: ctx.db }, args) };
  const url = 'https://example.test/packing-share';
  const headers = { Origin: 'https://www.john-ta.com', 'X-Packing-Token': link.token };
  const preflight = await api.view({}, new Request(url, { method: 'OPTIONS', headers }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
  assert.equal((await api.view(http, new Request(url + '?token=' + link.token))).status, 404);
  const request = new Request(url, { headers });
  const response = await api.view(http, request);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).name, 'Test trip');
  await api.revokeShare.handler(ctx, link);
  assert.equal((await api.view(http, request)).status, 404);
});

test('guest writes apply only to matching items of an editable trip and cannot undo revocation', async () => {
  const api = await backend, ctx = context(), draft = state();
  const other = { id: 'private', name: 'Private', sections: [{ id: 'secret', name: 'Things', items: [] }] };
  draft.trips.push(other);
  await api.save.handler(ctx, { state: draft, expectedVersion: 0 });
  await api.createShare.handler(ctx, link);
  const guest = { db: ctx.db };
  const edit = change => api.editSharedTrip.handler(guest, { token: link.token, edit: change });
  const add = { action: 'add', sectionId: 'trip-section', label: 'Hat' };
  const target = { sectionId: add.sectionId, itemId: 'trip-wallet', previous: 'Wallet' };
  assert.equal((await edit(add)).error, 403);
  await assert.rejects(api.setShareEditing.handler(ctx, { ...link, token: 'b'.repeat(64), editable: true }));
  await api.setShareEditing.handler(ctx, { ...link, editable: true });
  assert.equal((await api.getShare.handler(ctx, { ...link, details: true })).editable, true);
  for (const sectionId of ['secret', 'template', 'unknown']) assert.equal((await edit({ ...add, sectionId })).error, 409);
  for (const label of [' ', 'a'.repeat(151)]) assert.equal((await edit({ ...add, label })).error, 400);
  assert.equal((await edit({ ...target, action: 'check', itemId: 'template-wallet', packed: false })).error, 409);
  assert.equal(ctx.rows[0].version, 1);
  const changed = await edit({ ...target, action: 'check', packed: false });
  assert.equal(changed.sections[0].items[0].packed, false);
  assert.equal(changed.editable, true);
  assert.doesNotMatch(JSON.stringify(changed), /template|private|owner|token|tripId|version|activeId/);
  await assert.rejects(api.save.handler(ctx, { state: draft, expectedVersion: 1 }), /another device/);
  assert.equal((await edit({ ...target, action: 'remove', packed: true })).error, 409);
  await edit({ ...target, action: 'rename', label: 'Purse' });
  assert.equal((await edit({ ...target, action: 'rename', label: 'Stale' })).error, 409);
  const added = await edit(add);
  assert.equal(added.sections[0].items[1].label, 'Hat');
  await edit({ ...target, action: 'remove', packed: false, previous: 'Purse' });
  const saved = await api.read.handler(ctx);
  assert.equal(saved.version, 5);
  assert.equal(saved.state.trips[0].sections[0].items.length, 1);
  assert.equal(saved.state.trips[0].sections[0].items[0].label, 'Hat');
  assert.deepEqual(saved.state.trips[1], other);
  assert.deepEqual(saved.state.template, state().template);
  await api.setShareEditing.handler(ctx, { ...link, editable: false });
  assert.equal((await edit(add)).error, 403);
  await api.revokeShare.handler(ctx, link);
  assert.equal(await edit(add), null);
});

test('editable links accept scoped POST requests without accepting a token from the body', async () => {
  const api = await backend, ctx = context();
  await api.save.handler(ctx, { state: state(), expectedVersion: 0 });
  const result = await api.createShare.handler(ctx, { ...link, editable: true });
  assert.equal(result.editable, true);
  const http = { runMutation: (_, args) => api.editSharedTrip.handler({ db: ctx.db }, args) };
  const post = (body, overrides) => api.view(http, new Request('https://example.test/packing-share', {
    method: 'POST', headers: { Origin: 'https://www.john-ta.com', 'X-Packing-Token': link.token, 'Content-Type': 'application/json', ...overrides }, body,
  }));
  const body = JSON.stringify({ action: 'add', sectionId: 'trip-section', label: 'Socks' });
  assert.equal((await post(body, { Origin: 'https://other.test' })).status, 403);
  assert.equal((await post(JSON.stringify(link), { 'X-Packing-Token': '' })).status, 404);
  assert.equal((await post('bad')).status, 400);
  assert.equal((await post('x'.repeat(4100))).status, 413);
  const response = await post(body);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).sections[0].items.at(-1).label, 'Socks');
  await api.revokeShare.handler(ctx, link);
  assert.equal((await post(body)).status, 404);
});
