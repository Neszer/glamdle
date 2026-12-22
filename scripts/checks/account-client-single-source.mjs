import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const fail = [];

const acct = read("account.js");

if (/\bfunction\s+esc\s*\(|\b(?:var|let|const)\s+esc\s*=/.test(acct)) {
  fail.push("account.js duplicates the `esc` helper from app.js. Build dynamic DOM nodes with createElement + textContent instead of innerHTML string concatenation.");
}
if (/\bfunction\s+\$\s*\(|\b(?:var|let|const)\s+\$\s*=\s*function\b/.test(acct)) {
  fail.push("account.js duplicates the `$` DOM helper from app.js. Reuse `window.glam$` exposed by app.js.");
}
if (/\.dist\.forEach\b/.test(acct)) {
  fail.push("account.js recalculates win rate from local `stats.dist`. Use `wins` and `winRate` returned by server/stats.js in `/api/sync`.");
}

function makeEl(tag, id = "") {
  return {
    tagName: tag.toUpperCase(),
    id,
    hidden: false,
    className: "",
    type: "",
    textContent: "",
    innerHTML: "",
    value: "",
    dataset: {},
    attrs: {},
    children: [],
    listeners: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    appendChild(child) { this.children.push(child); return child; },
    querySelector() { return null; },
    focus() {},
  };
}

const ids = [
  "bAccount", "saveNote", "acctLine", "historyBlock", "historyList",
  "endCard", "acctErr", "accountCard", "acctForm", "acctSigned",
  "acctTitle", "acctWho", "acctEmail", "acctPassword", "acctBrokers",
];
const elements = Object.fromEntries(ids.map((id) => [id, makeEl("div", id)]));
elements.endCard.hidden = true;

const documentStub = {
  getElementById(id) { return elements[id] || null; },
  createElement(tag) { return makeEl(tag); },
  addEventListener() {},
};

const windowStub = {
  glam$: (id) => documentStub.getElementById(id),
  glamSnapshot: () => ({
    today: 36,
    importId: "check-device-1",
    stats: { played: 4, starsSum: 0, streak: 0, best: 0, lastDay: 36, dist: [4, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    badges: {},
    result: null,
  }),
  glamApplyServer() {},
};

const fetchStub = async (url) => {
  if (url === "/api/me") {
    return {
      ok: true,
      json: async () => ({
        user: { id: "u1", email: "ada@example.com", name: "Ada" },
        providers: [
          { id: "email", label: "Email" },
          { id: "grok-google", label: 'Google <img src=x onerror=1>' },
        ],
      }),
    };
  }
  if (url === "/api/sync") {
    return {
      ok: true,
      json: async () => ({
        user: { id: "u1", email: "ada@example.com", name: "Ada" },
        stats: { played: 4, starsSum: 20, streak: 3, best: 3, lastDay: 36, dist: [4, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
        badges: {},
        wins: 3,
        winRate: 0.75,
        history: [{ day: 36, stars: 6 }],
      }),
    };
  }
  return { ok: false, json: async () => ({ error: "unexpected " + url }) };
};

const ctx = {
  window: windowStub,
  document: documentStub,
  fetch: fetchStub,
  location: { pathname: "/", href: "http://127.0.0.1/" },
  Object,
  Promise,
  Math,
  JSON,
  Error,
  String,
};
ctx.globalThis = ctx;

vm.runInNewContext(acct, ctx, { filename: "account.js" });
await new Promise((r) => setTimeout(r, 20));

const expectedLine = "ada@example.com · win rate 75% (3 of 4 looks kept the streak).";
if (elements.acctLine.textContent !== expectedLine) {
  fail.push(`account.js rendered acctLine=${JSON.stringify(elements.acctLine.textContent)} instead of ${JSON.stringify(expectedLine)}. Read wins and winRate from the server record instead of recalculating from local stats.dist.`);
}

const brokerRow = elements.acctBrokers.children[0];
const brokerBtn = brokerRow && brokerRow.children[0];
if (!brokerBtn || brokerBtn.tagName !== "BUTTON" || brokerBtn.dataset.broker !== "grok-google" || brokerBtn.textContent !== "Continue with Google <img src=x onerror=1>") {
  fail.push("account.js should construct OAuth broker buttons with createElement('button'), dataset.broker, and textContent (no innerHTML + esc).");
}

if (fail.length) {
  console.error("account-client-single-source: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log("account-client-single-source: ok (account.js reuses window.glam$, builds broker buttons via DOM, and reads server wins/winRate)");
