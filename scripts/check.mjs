import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("./checks/", import.meta.url));
let failed = 0;
for (const name of readdirSync(dir).filter((f) => f.endsWith(".mjs")).sort()) {
  const run = spawnSync(process.execPath, [dir + name], { stdio: "inherit" });
  if (run.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
