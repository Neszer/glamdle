import { readFileSync, readdirSync, existsSync } from "node:fs";

const root = new URL("../../", import.meta.url).pathname;
const sources = readdirSync(root).filter((f) => /\.(js|html|css|md|webmanifest)$/.test(f));
const headings = new Set([...readFileSync(root + "README.md", "utf8").matchAll(/^#+\s+(.+)$/gm)].map((m) => m[1].trim()));
const fail = [];

for (const file of sources) {
  const text = readFileSync(root + file, "utf8");
  for (const m of text.matchAll(/\b([A-Za-z0-9_][\w./-]*\.md)\b/g)) {
    if (!existsSync(root + m[1])) fail.push(`${file} mentions ${m[1]}, which does not exist. Create it or delete the pointer.`);
  }
  for (const m of text.matchAll(/README,?\s+["“]([^"”]+)["”]/g)) {
    if (!headings.has(m[1])) fail.push(`${file} points at README section "${m[1]}", which does not exist. Add the section or delete the pointer.`);
  }
}

if (fail.length) {
  console.error("dangling-pointers: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log(`dangling-pointers: ok (${sources.length} files; every mentioned .md file and README section exists)`);
