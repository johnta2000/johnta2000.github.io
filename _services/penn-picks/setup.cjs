// Run this from the Mac where the Convex CLI is signed in. Never pass a deploy
// key on the command line or put one in the site. Only the public URL is saved.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
process.chdir(__dirname);
const cloud = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.convex\.cloud$/;
const file = ".production-url";
const cli = "node_modules/convex/bin/main.js";
const run = (exe,...args) => execFileSync(exe,args,{stdio:"inherit"});
const options = ["--typecheck","disable","--codegen","disable"];

async function setup() {
  if (process.argv[2] === "--capture") {
    const url = process.env.PENN_PICKS_URL;
    if (!cloud.test(url)) throw Error("Unexpected Convex URL.");
    fs.writeFileSync(file+".tmp",url+"\n");
    return;
  }
  // Ignore target overrides inherited from unrelated projects.
  for (const key of Object.keys(process.env)) if (key.startsWith("CONVEX_")) delete process.env[key];
  if (fs.existsSync(".env")) throw Error("Unexpected .env in the game service.");
  if (!fs.existsSync(cli)) run("npm","install","--no-audit","--no-fund");
  if (!fs.existsSync(".env.local")) {
    run(process.execPath,cli,"dev","--once","--configure","new","--project","penn-picks",
      "--dev-deployment","cloud",...options);
  }
  const env = fs.readFileSync(".env.local","utf8");
  const targets = env.split(/\r?\n/).filter(line => /^\s*(?:export\s+)?CONVEX_(DEPLOYMENT|DEPLOY_KEY|SELF_HOSTED_\w+)\s*=/.test(line));
  if (targets.length !== 1 || !/^CONVEX_DEPLOYMENT=dev:[a-z0-9-]+\s+#\s*team: [^,]+, project: penn-picks\s*$/.test(targets[0])) {
    throw Error("Stopped. Expected a dedicated penn-picks cloud project.");
  }
  run(process.execPath,cli,"deploy","--yes",...options,
    "--cmd-url-env-var-name","PENN_PICKS_URL","--cmd","node setup.cjs --capture");
  const url = fs.readFileSync(file+".tmp","utf8").trim();
  if (!cloud.test(url)) throw Error("Unexpected Convex URL.");
  const response = await fetch(url+"/api/query",{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({path:"dives:version",format:"convex_encoded_json",args:[{}]}),
    signal:AbortSignal.timeout(15000)
  });
  if (!response.ok || (await response.json()).value !== "penn-picks-1") throw Error("Could not verify Penn Picks.");
  fs.renameSync(file+".tmp",file);
  console.log("Penn Picks verified at "+url+". Tell Codex it’s ready.");
}
setup().catch(error => { console.error(error.message); process.exitCode=1; });
