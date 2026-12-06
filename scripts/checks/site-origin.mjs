import { readFileSync, existsSync } from "node:fs";

const root = new URL("../../", import.meta.url).pathname;
const read = (p) => readFileSync(root + p, "utf8");
const fail = [];

const html = read("index.html");
const metaUrls = [...html.matchAll(/<meta (?:property|name)="((?:og|twitter):(?:url|image))" content="([^"]+)"/g)].map((m) => ({ tag: m[1], url: new URL(m[2]) }));
if (metaUrls.length < 3) fail.push(`index.html has ${metaUrls.length} og/twitter url or image tags; expected og:url, og:image and twitter:image. Crawlers need absolute URLs there.`);

const origins = new Set(metaUrls.map((m) => m.url.origin));
if (origins.size > 1) {
  fail.push(`index.html og/twitter URLs use different origins (${[...origins].join(", ")}). Link previews break on the odd ones out; give every URL the same origin.`);
}

for (const { tag, url } of metaUrls) {
  if (/image$/.test(tag) && url.pathname !== "/" && !existsSync(root + url.pathname.slice(1))) {
    fail.push(`${tag} points at ${url.pathname}, which is not in the repo. Add the file or fix the path.`);
  }
}

const play = read("README.md").match(/\*\*Play:\*\* \[([^\]]+)\]\(([^)]+)\)/);
const [origin] = origins;
if (!play) fail.push('README.md no longer has a "**Play:** [url](url)" line to compare with the site origin. Update scripts/checks/site-origin.mjs.');
else if (play[1] !== play[2] || new URL(play[2]).origin !== origin) {
  fail.push(`README.md Play link (${play[2]}) does not match the index.html origin (${origin}). Update the README when the domain changes.`);
}

if (fail.length) {
  console.error("site-origin: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log(`site-origin: ok (og/twitter URLs and README Play link all on ${origin})`);
