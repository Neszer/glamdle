import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";

const root = new URL("../../", import.meta.url).pathname;
const read = (p) => readFileSync(root + p, "utf8");
const fail = [];

const sw = vm.createContext({ self: { addEventListener() {} } });
vm.runInContext(read("sw.js"), sw);
const { CACHE, FILES } = sw;

const faces = vm.createContext({});
vm.runInContext(read("faces.js") + ";this.FACES=FACES", faces);

const normalize = (ref) => ref.replace(/^\.\//, "").split(/[?#]/)[0] || "./";
const referenced = new Map();
const need = (ref, from) => {
  if (/^(https?:|data:|mailto:|#)/.test(ref)) return;
  const path = normalize(ref);
  if (!referenced.has(path)) referenced.set(path, from);
};

for (const page of readdirSync(root).filter((f) => f.endsWith(".html"))) {
  for (const m of read(page).matchAll(/\b(?:src|href)="([^"]*)"/g)) need(m[1], page);
}
for (const m of read("styles.css").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) need(m[1], "styles.css");
for (const icon of JSON.parse(read("manifest.webmanifest")).icons) need(icon.src, "manifest.webmanifest");
for (const face of faces.FACES) need(face.src, "faces.js");

const cached = new Set(FILES.map(normalize));
for (const [path, from] of referenced) {
  if (!cached.has(path)) fail.push(`${path} is used by ${from} but missing from FILES in sw.js. Add it to FILES, then bump CACHE.`);
}
for (const path of cached) {
  if (path !== "./" && !existsSync(root + path)) fail.push(`${path} is listed in FILES in sw.js but does not exist. Remove it from FILES; cache.addAll rejects on a missing file and the offline install fails.`);
}

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let base = null;
try {
  base = git("merge-base", "HEAD", "origin/main");
} catch {}
if (base) {
  const changed = git("diff", "--name-only", base).split("\n").filter(Boolean);
  const shipped = changed.filter((f) => f !== "sw.js" && cached.has(normalize(f)));
  const baseCache = vm.createContext({ self: { addEventListener() {} } });
  vm.runInContext(git("show", `${base}:sw.js`), baseCache);
  if (shipped.length && baseCache.CACHE === CACHE) {
    fail.push(`${shipped.join(", ")} changed but CACHE is still "${CACHE}" in sw.js. Bump it (glamdle-v${Number(CACHE.replace(/\D/g, "")) + 1}) or installed copies keep serving the old files cache-first.`);
  }
}

if (fail.length) {
  console.error("precache: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log(`precache: ok (${referenced.size} referenced assets all in sw.js FILES; CACHE bumped when shipped files change${base ? "" : "; bump check skipped, no origin/main"})`);
