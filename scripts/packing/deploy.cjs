// Run with --apply for a dry run followed by a checked deployment.
// Only replace the Packing functions. Extend the current schema and HTTP router in place.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { brotliCompressSync } = require('node:zlib');
const esbuild = require('esbuild');
const { defineSchema, defineTable } = require('convex/server');
const { v } = require('convex/values');
const deployment = 'rapid-shark-565';
const url = 'https://' + deployment + '.convex.cloud';
const version = '1.41.0';
const check = (ok, message) => { if (!ok) throw Error(message); };
const fingerprint = x => JSON.stringify(x.moduleHashes.map(m => [m.environment, m.path, m.hash]).sort());

// Import the deployed default through the module loader. Deployments may
// export an object literal, a named binding, or a re-export. Leave their
// existing dependency paths intact instead of resolving against local files.
async function extendLive(module, extension) {
  const result = await esbuild.build({
    stdin: { contents: `
      import live from 'current-module';
      export * from 'current-module';
      ${extension}
    `, sourcefile: 'extend-' + module.path },
    bundle: true, write: false, format: 'esm', platform: 'browser', target: 'esnext',
    logLevel: 'silent',
    plugins: [{
      name: 'live-module',
      setup(build) {
        build.onResolve({ filter: /^current-module$/ }, () => ({ path: module.path, namespace: 'live' }));
        build.onLoad({ filter: /.*/, namespace: 'live' }, () => ({ contents: module.source, loader: 'js' }));
        build.onResolve({ filter: /.*/ }, args => ({ path: args.path, external: true }));
      },
    }],
  });
  delete module.sourceMap;
  module.source = result.outputFiles[0].text;
}

async function prepare(snapshot, hashes) {
  const router = { ...snapshot.modules.find(m => m.path === 'http.js') };
  const schema = { ...snapshot.modules.find(m => m.path === 'schema.js') };
  const current = snapshot.modules.find(m => m.path === 'packing.js');
  check(current?.source && schema.source && router.source, 'Missing required live module.');
  const installed = router.source.includes('/packing-share');
  const handler = snapshot.modules.find(m => m.path === 'packingShareHttp.js');
  check(installed === schema.source.includes('packingShares') && installed === !!handler &&
    (!installed || (router.source.includes('./packingShareHttp.js') && current.source.includes('sharedTrip'))),
    'Sharing already exists in an unexpected form or is partially deployed. Check live modules before continuing.');
  const upgraded = installed && handler.source.includes('editSharedTrip');
  const table = defineTable({ owner: v.string(), tripId: v.string(), token: v.string(), editable: v.optional(v.boolean()) })
    .index('by_owner_trip', ['owner', 'tripId']).index('by_token', ['token']);
  const [definition] = JSON.parse(defineSchema({ packingShares: table }).export()).tables;
  if (!upgraded) {
    await extendLive(schema, `
      export default {
        export() {
          const result = JSON.parse(live.export());
          const existing = result.tables.find(t => t.tableName === 'packingShares');
          const next = ${JSON.stringify(definition)};
          if (!!existing !== ${installed}) throw Error('Unexpected packingShares table');
          if (existing) {
            const fields = existing.documentType.value;
            if (!fields.owner || !fields.token || !fields.tripId || fields.editable) throw Error('Unexpected packingShares fields');
            fields.editable = next.documentType.value.editable;
          } else result.tables.push(next);
          return JSON.stringify(result);
        }
      };
    `);
    await extendLive(router, `
      import {view as packingShareView} from './packingShareHttp.js';
      for (const method of ${installed ? "['POST']" : "['GET', 'POST', 'OPTIONS']"}) {
        live.route({path:'/packing-share',method,handler:packingShareView});
      }
      export default live;
    `);
  }
  const modules = ['packing', 'packingShareHttp'].map(name => ({
    path: name + '.js', environment: 'isolate',
    source: esbuild.buildSync({
      entryPoints: [path.resolve(__dirname, '../../convex', name + '.ts')],
      bundle: true, write: false, format: 'esm', platform: 'browser', target: 'esnext',
    }).outputFiles[0].text,
  }));
  const replaced = new Set(['schema.js', 'http.js', 'packing.js', 'packingShareHttp.js']);
  const unchangedModuleHashes = hashes.moduleHashes.filter(m => !replaced.has(m.path))
    .map(m => ({ path: m.path, environment: m.environment, sha256: m.hash }));
  const nodeVersion = hashes.nodeVersion || snapshot.nodeVersion;
  return {
    functions: snapshot.config.functions,
    appDefinition: {
      definition: null, dependencies: [], schema, changedModules: [router, ...modules],
      unchangedModuleHashes, udfServerVersion: snapshot.udfServerVersion,
    },
    componentDefinitions: [], nodeDependencies: hashes.nodeDependencies || [],
    ...(nodeVersion ? { nodeVersion } : {}),
  };
}

async function deploy() {
  const config = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.convex/config.json'), 'utf8'));
  const auth = await fetch('https://api.convex.dev/api/deployment/authorize_within_current_project', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.accessToken, 'Content-Type': 'application/json', 'Convex-Client': 'npm-cli-' + version },
    body: JSON.stringify({ selectedDeploymentName: deployment, projectSelection: {
      kind: 'teamAndProjectSlugs', teamSlug: 'john-ta-af559', projectSlug: 'john-ta-projects',
    } }),
  });
  check(auth.ok, 'Convex authorization failed (' + auth.status + ').');
  const credentials = await auth.json();
  check(credentials.url === url && credentials.adminKey, 'Unexpected deployment.');
  const call = async (endpoint, args, compress = false) => {
    const body = JSON.stringify({ ...args, adminKey: credentials.adminKey });
    const response = await fetch(url + endpoint, {
      method: 'POST',
      headers: { Authorization: 'Convex ' + credentials.adminKey, 'Content-Type': 'application/json',
        ...(compress ? { 'Content-Encoding': 'br' } : {}) },
      body: compress ? brotliCompressSync(body) : body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const code = String(error.code || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 70);
      throw Error(endpoint + ' failed (' + response.status + ') ' + code);
    }
    return response.json();
  };
  const hashes = await call('/api/get_config_hashes', { version });
  const unchanged = async () => check(fingerprint(await call('/api/get_config_hashes', { version })) === fingerprint(hashes),
    'Live code changed. Rerun against the new version.');
  const snapshot = await call('/api/get_config', { version });
  await unchanged();
  const backup = fs.mkdtempSync(path.join(os.tmpdir(), 'packing-backup-'));
  fs.chmodSync(backup, 0o700);
  fs.writeFileSync(path.join(backup, 'modules.json'), JSON.stringify(snapshot), { mode: 0o600 });
  console.log('Checked personal deployment. Private backup:', backup);
  const request = await prepare(snapshot, hashes);
  for (const dryRun of (process.argv.includes('--apply') ? [true, false] : [true])) {
    await unchanged();
    const startPush = await call('/api/deploy2/start_push', { ...request, dryRun }, true);
    check(!Object.keys(startPush.app?.childComponents || {}).length, 'Unexpected child components.');
    let ready = false;
    for (let i = 0; i < 30; i++) {
      const state = await call('/api/deploy2/wait_for_schema', { schemaChange: startPush.schemaChange, timeoutMs: 1000, dryRun });
      if (state.type === 'complete') { ready = true; break; }
      check(state.type === 'inProgress', 'Schema validation failed.');
    }
    check(ready, 'Timed out waiting for schema validation.');
    await unchanged();
    const result = await call('/api/deploy2/finish_push', { startPush, dryRun, message: 'Allow scoped edits on shared packing trips' }, true);
    const diff = result.componentDiffs?.[''];
    check(!diff?.moduleDiff?.removed?.length && !diff?.indexDiff?.removed_indexes?.length &&
      !result.authDiff?.removed?.length && !result.authDiff?.added?.length, 'Unexpected removals or auth changes.');
    if (dryRun) { console.log('Dry run passed.'); continue; }
    const after = await call('/api/get_config_hashes', { version });
    for (const m of request.appDefinition.unchangedModuleHashes) {
      check(after.moduleHashes.some(a => a.path === m.path && a.environment === m.environment && a.hash === m.sha256),
        'Unrelated module changed: ' + m.path);
    }
    const endpoint = 'https://' + deployment + '.convex.site/packing-share';
    const origin = 'https://www.john-ta.com';
    const preflight = await fetch(endpoint, { method: 'OPTIONS', headers: { Origin: origin } });
    check(preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === origin, 'Check the live OPTIONS route.');
    const invalid = await fetch(endpoint, { headers: { Origin: origin, 'X-Packing-Token': 'invalid' } });
    check(invalid.status === 404 && await invalid.text() === 'null', 'Check invalid guest access.');
    const denied = await fetch(endpoint, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
      'X-Packing-Token': 'invalid' }, body: '{}' });
    check(denied.status === 404 && preflight.headers.get('access-control-allow-methods')?.includes('POST'), 'Check guest write protection.');
    console.log('Packing backend deployed. Verified the share route and rejected invalid reads and writes.');
  }
}

module.exports = { prepare };
if (require.main === module) deploy().catch(error => {
  console.error(error.message, error.cause?.code || '');
  process.exitCode = 1;
});
