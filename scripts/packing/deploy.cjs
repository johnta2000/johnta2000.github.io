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

function prepare(snapshot, hashes) {
  const router = { ...snapshot.modules.find(m => m.path === 'http.js') };
  const schema = { ...snapshot.modules.find(m => m.path === 'schema.js') };
  const current = snapshot.modules.find(m => m.path === 'packing.js');
  check(current?.source && schema.source && router.source, 'Missing required live module.');
  check(!router.source.includes('/packing-share') && !schema.source.includes('packingShares'),
    'Sharing already exists or is partially deployed. Check live modules before continuing.');
  const getDefault = module => {
    const name = module.source.match(/export\s*\{\s*(\w+)\s+as\s+default\s*\}/)?.[1];
    check(name, 'Cannot identify the live export in ' + module.path);
    delete module.sourceMap;
    return name;
  };
  const table = defineTable({ owner: v.string(), tripId: v.string(), token: v.string() })
    .index('by_owner_trip', ['owner', 'tripId']).index('by_token', ['token']);
  const tables = JSON.parse(defineSchema({ packingShares: table }).export()).tables;
  const schemaName = getDefault(schema);
  schema.source += `
    (() => {
      const previous = ${schemaName}.export.bind(${schemaName});
      ${schemaName}.export = () => {
        const result = JSON.parse(previous());
        result.tables.push(...${JSON.stringify(tables)});
        return JSON.stringify(result);
      };
    })();
  `;
  const routerName = getDefault(router);
  router.source = `import {view as packingShareView} from './packingShareHttp.js';\n` + router.source +
    `\nfor (const method of ['GET', 'OPTIONS']) ${routerName}.route({path:'/packing-share',method,handler:packingShareView});\n`;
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
    check(response.ok, endpoint + ' failed (' + response.status + ').');
    return response.json();
  };
  const hashes = await call('/api/get_config_hashes', { version });
  const unchanged = async () => check(fingerprint(await call('/api/get_config_hashes', { version })) === fingerprint(hashes),
    'Live code changed. Rerun against the new version.');
  const snapshot = await call('/api/get_config', { version });
  await unchanged();
  const request = prepare(snapshot, hashes);
  const backup = fs.mkdtempSync(path.join(os.tmpdir(), 'packing-backup-'));
  fs.chmodSync(backup, 0o700);
  fs.writeFileSync(path.join(backup, 'modules.json'), JSON.stringify(snapshot), { mode: 0o600 });
  console.log('Checked personal deployment. Private backup:', backup);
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
    const result = await call('/api/deploy2/finish_push', { startPush, dryRun, message: 'Share one packing trip by revocable link' }, true);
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
    console.log('Packing sharing deployed and verified. Reload Packing to see Share.');
  }
}

module.exports = { prepare };
if (require.main === module) deploy().catch(error => {
  console.error(error.message, error.cause?.code || '');
  process.exitCode = 1;
});
