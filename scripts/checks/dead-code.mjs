import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const fail = [];

function listJsFiles(dirRel) {
  const dir = path.join(root, dirRel);
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = `${dirRel}/${entry.name}`;
    if (entry.isDirectory()) out.push(...listJsFiles(rel));
    else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) out.push(rel);
  }
  return out.sort();
}

const serverFiles = listJsFiles("server").filter((f) => !f.endsWith(".test.js"));
const consumerFiles = [...listJsFiles("server"), ...listJsFiles("scripts")];
const contents = new Map(consumerFiles.map((rel) => [rel, read(rel)]));

function extractExports(src) {
  const names = [];
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    names.push(m[1]);
  }
  for (const m of src.matchAll(/^export\s*\{([^}]+)\}/gm)) {
    for (const part of m[1].split(",")) {
      const cleaned = part.trim().split(/\s+as\s+/).pop().trim();
      if (cleaned) names.push(cleaned);
    }
  }
  return [...new Set(names)];
}

function importsNameFrom(otherSrc, base, name) {
  const escBase = base.replace(".", "\\.");
  const staticRe = new RegExp(`import\\s*\\{([^{}]+)\\}\\s*from\\s*["'][^"']*${escBase}["']`, "g");
  for (const m of otherSrc.matchAll(staticRe)) {
    const imported = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim());
    if (imported.includes(name)) return true;
  }
  const dynamicDestructRe = new RegExp(`\\{([^{}]+)\\}\\s*=\\s*await\\s+import\\([^\\n]*${escBase}[^\\n]*\\)`, "g");
  for (const m of otherSrc.matchAll(dynamicDestructRe)) {
    const imported = m[1].split(",").map((s) => s.trim().split(/\s*:\s*/)[0].trim());
    if (imported.includes(name)) return true;
  }
  const dynamicObjRe = new RegExp(`(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*await\\s+import\\([^\\n]*${escBase}[^\\n]*\\)`, "g");
  for (const m of otherSrc.matchAll(dynamicObjRe)) {
    if (new RegExp(`\\b${m[1]}\\.${name}\\b`).test(otherSrc)) return true;
  }
  const nsRe = new RegExp(`import\\s+\\*\\s+as\\s+([A-Za-z_$][\\w$]*)\\s+from\\s*["'][^"']*${escBase}["']`, "g");
  for (const m of otherSrc.matchAll(nsRe)) {
    if (new RegExp(`\\b${m[1]}\\.${name}\\b`).test(otherSrc)) return true;
  }
  return false;
}

for (const rel of serverFiles) {
  const src = contents.get(rel);
  const base = path.basename(rel);
  const exported = extractExports(src);
  for (const name of exported) {
    const used = consumerFiles.some((other) => other !== rel && importsNameFrom(contents.get(other), base, name));
    if (!used) {
      fail.push(`${rel}: exported "${name}" has no importers. Delete it if dead code, or remove the \`export\` keyword if it is module-private.`);
    }
  }
}

const appSrc = read("app.js");
const acctSrc = read("account.js");
const sWrites = new Set([...appSrc.matchAll(/\bS\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)].map((m) => m[1]));
for (const prop of [...sWrites].sort()) {
  const allRe = new RegExp(`\\bS\\.${prop}\\b`, "g");
  const writeRe = new RegExp(`\\bS\\.${prop}\\s*=(?!=)`, "g");
  const total = [...appSrc.matchAll(allRe)].length + [...acctSrc.matchAll(allRe)].length;
  const writes = [...appSrc.matchAll(writeRe)].length + [...acctSrc.matchAll(writeRe)].length;
  if (total <= writes) {
    fail.push(`app.js: state property \`S.${prop}\` is written (${writes}x) but never read. Remove the dead assignment.`);
  }
}

if (fail.length) {
  console.error("dead-code: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log("dead-code: ok (every server export has an importer; no write-only S.* state fields)");
