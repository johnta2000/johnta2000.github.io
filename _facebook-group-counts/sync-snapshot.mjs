import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [snapshotPath] = process.argv.slice(2);
if (!snapshotPath || process.argv.length !== 3) {
  throw new Error("Pass the path to one dated snapshot.");
}
const { date, groups } = JSON.parse(readFileSync(snapshotPath, "utf8"));
const directory = fileURLToPath(new URL(".", import.meta.url));
const cli = fileURLToPath(new URL("../node_modules/.bin/convex", import.meta.url));
execFileSync(cli, [
  "run",
  "facebookGroupCounts:save",
  JSON.stringify({ date, groups }),
  "--deployment",
  "merry-zebra-914",
], { cwd: directory, stdio: "inherit" });
