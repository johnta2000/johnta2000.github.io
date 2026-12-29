const { test } = require('node:test');
const assert = require('node:assert/strict');
const { prepare } = require('./deploy.cjs');
const esm = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const prior = { schemaValidation: true, tables: [{ tableName: 'packingWorkspaces' }, { tableName: 'unrelated' }] };
const schemaObject = '{export(){return ' + JSON.stringify(JSON.stringify(prior)) + ';}}';
const routerObject = "{routes:['existing'],route({ method, path }) { this.routes.push(method + ' ' + path); }}";

function fixture(schema, router) {
  const snapshot = {
    modules: [
      { path: 'schema.js', source: schema, sourceMap: 'old' },
      { path: 'http.js', source: router, sourceMap: 'old' },
      { path: 'packing.js', source: 'export const read = 1;' },
      { path: 'other.js', source: 'export const keep = 1;' },
    ],
    config: { functions: 'convex/' }, udfServerVersion: '1.41.0',
  };
  return [snapshot, { moduleHashes: snapshot.modules.map(m => ({ path: m.path, environment: 'isolate', hash: 'saved' })) }];
}

for (const [name, schema, router] of [
  ['direct object exports', 'export default ' + schemaObject, 'export default ' + routerObject],
  ['bundled aliases', 'const s=' + schemaObject + '; export {s as default};', 'const r=' + routerObject + '; export {r as default};'],
  ['mixed exports', 'export default ' + schemaObject, 'export const keep = 1; const r=' + routerObject + '; export {r as default};'],
]) {
  test('stage sharing with ' + name + ' while retaining live tables and routes', async () => {
    const args = fixture(schema, router);
    const original = structuredClone(args);
    const { appDefinition: app } = await prepare(...args);
    assert.deepEqual(args, original);
    assert.deepEqual(app.unchangedModuleHashes, [{ path: 'other.js', environment: 'isolate', sha256: 'saved' }]);
    assert.equal(app.schema.sourceMap, undefined);
    const live = (await import(esm(app.schema.source))).default;
    const next = JSON.parse(live.export());
    const added = next.tables.pop();
    assert.deepEqual(next, prior);
    assert.equal(added.tableName, 'packingShares');
    assert.deepEqual(added.indexes.map(i => i.indexDescriptor), ['by_owner_trip', 'by_token']);
    const [http, packing, guest] = app.changedModules;
    assert.equal((await import(esm(packing.source))).sharedTrip.isInternal, true);
    const routes = await import(esm(http.source.replace('./packingShareHttp.js', esm(guest.source))));
    assert.deepEqual(routes.default.routes, ['existing', 'GET /packing-share', 'OPTIONS /packing-share']);
    if (name === 'mixed exports') assert.equal(routes.keep, 1);
  });
}

test('keep deployed relative imports and reject missing defaults and duplicate links', async () => {
  const schema = 'export default ' + schemaObject;
  const router = "import r from './_deps/live.js'; export default r;";
  const { appDefinition } = await prepare(...fixture(schema, router));
  assert.match(appDefinition.changedModules[0].source, /from ["']\.\/_deps\/live\.js["']/);
  await assert.rejects(prepare(...fixture('export const unrelated = 1;', router)), /default/);
  await assert.rejects(prepare(...fixture(schema, router + " r.route({path:'/packing-share'});")), /already exists/);
});
