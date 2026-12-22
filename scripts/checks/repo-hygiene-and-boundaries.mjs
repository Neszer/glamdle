import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const fail = [];

const docFiles = [
  "README.md",
  ...readdirSync(root).filter((f) => f.endsWith(".html")).sort(),
];
for (const rel of docFiles) {
  const lines = read(rel).split("\n");
  lines.forEach((line, idx) => {
    if (/\bthis (?:branch|pr|pull request)\b/i.test(line)) {
      fail.push(`${rel}:${idx + 1} contains PR/branch-scoped prose ("${line.trim()}"). Write docs for the merged codebase, not the PR diff.`);
    }
  });
}

const codeFiles = [
  "app.js",
  "account.js",
  "sw.js",
  ...readdirSync(path.join(root, "server")).filter((f) => f.endsWith(".js")).sort().map((f) => `server/${f}`),
];
for (const rel of codeFiles) {
  const lines = read(rel).split("\n");
  lines.forEach((line, idx) => {
    if (/eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck/.test(line)) {
      fail.push(`${rel}:${idx + 1} contains a lint/type suppression comment. Fix the underlying issue instead.`);
    }
  });
}

const swSource = read("sw.js");
const listeners = {};
const swCtx = {
  location: { origin: "https://glamdle.example" },
  URL,
  caches: {
    open: async () => ({ addAll: async () => {}, put: async () => {} }),
    keys: async () => [],
    delete: async () => true,
    match: async () => undefined,
  },
  fetch: async () => ({ clone: () => ({}) }),
  self: {
    addEventListener(name, fn) { listeners[name] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  },
};
swCtx.globalThis = swCtx;
vm.runInNewContext(swSource, swCtx, { filename: "sw.js" });

if (!Array.isArray(swCtx.FILES)) {
  fail.push("sw.js must define `var FILES = [...]` for offline precaching.");
} else {
  for (const entry of swCtx.FILES) {
    if (entry.startsWith("/api/") || entry.startsWith("api/")) {
      fail.push(`sw.js precaches API path "${entry}". Never cache /api/ responses in the service worker.`);
    } else if (entry !== "./" && !existsSync(path.join(root, entry))) {
      fail.push(`sw.js precaches missing file "${entry}". Remove it or add the file.`);
    }
  }
}

if (typeof listeners.fetch !== "function") {
  fail.push("sw.js does not register a fetch listener.");
} else {
  for (const apiPath of ["/api/me", "/api/record?today=36", "/api/auth/get-session"]) {
    let intercepted = false;
    listeners.fetch({
      request: { method: "GET", mode: "cors", url: `https://glamdle.example${apiPath}` },
      respondWith() { intercepted = true; },
    });
    if (intercepted) {
      fail.push(`sw.js intercepted GET ${apiPath} via respondWith(). Keep /api/ network-only so cached shells cannot replay stale auth or score responses.`);
    }
  }
}

if (fail.length) {
  console.error("repo-hygiene-and-boundaries: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log("repo-hygiene-and-boundaries: ok (no branch prose or suppressions; sw.js leaves /api/ network-only)");
