import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const fail = [];

const appSource = read("app.js");
const appEpochMatch = appSource.match(/\bvar\s+EPOCH\s*=\s*\[\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*\]/);
if (!appEpochMatch) {
  fail.push('app.js must define `var EPOCH = [year, month, day];` as the single puzzle start date.');
}
const appEpoch = appEpochMatch ? appEpochMatch.slice(1).map(Number) : null;

const serverDir = path.join(root, "server");
for (const name of readdirSync(serverDir).filter((f) => f.endsWith(".js")).sort()) {
  if (name === "epoch.js") continue;
  const rel = `server/${name}`;
  const src = read(rel);
  if (!name.endsWith(".test.js")) {
    if (/\b(?:const|let|var)\s+EPOCH\b/.test(src)) {
      fail.push(`${rel} declares its own EPOCH. Import { EPOCH, puzzleDay } from "./epoch.js" instead of duplicating app.js.`);
    }
    if (appEpoch) {
      const [y, m, d] = appEpoch;
      const utcRe = new RegExp(`Date\\.UTC\\(\\s*${y}\\s*,\\s*${m}\\s*,\\s*${d}\\s*\\)`);
      const arrRe = new RegExp(`\\[\\s*${y}\\s*,\\s*${m}\\s*,\\s*${d}\\s*\\]`);
      if (utcRe.test(src) || arrRe.test(src)) {
        fail.push(`${rel} hardcodes the puzzle start date (${y}, ${m}, ${d}). Import { EPOCH, puzzleDay } from "./epoch.js" instead.`);
      }
    }
  }
}

const httpTest = read("server/http.test.js");
if (/\btoday\s*:\s*\d+\b/.test(httpTest) || /\/api\/record\?today=\d+\b/.test(httpTest)) {
  fail.push('server/http.test.js hardcodes a calendar day number for `today`. Use `puzzleDay()` from "./epoch.js" so the test does not rot when the date advances.');
}

const epochModPath = path.join(serverDir, "epoch.js");
if (!existsSync(epochModPath)) {
  fail.push('server/epoch.js is missing. Create it to read EPOCH from app.js and export puzzleDay() for server/index.js and tests.');
} else if (appEpoch) {
  const { EPOCH, puzzleDay } = await import(pathToFileURL(path.join(serverDir, "epoch.js")).href);
  if (!Array.isArray(EPOCH) || EPOCH.length !== 3 || EPOCH.some((v, i) => v !== appEpoch[i])) {
    fail.push(`server/epoch.js EPOCH (${JSON.stringify(EPOCH)}) does not match app.js EPOCH (${JSON.stringify(appEpoch)}).`);
  }
  const dayNoMatch = appSource.match(/function dayNo\(\)\{[^\n]+\}/);
  if (!dayNoMatch) {
    fail.push("app.js no longer contains `function dayNo(){...}` for parity checking.");
  } else {
    const sampleDates = [
      new Date(appEpoch[0], appEpoch[1], appEpoch[2] - 1),
      new Date(appEpoch[0], appEpoch[1], appEpoch[2]),
      new Date(appEpoch[0], appEpoch[1], appEpoch[2] + 1),
      new Date(appEpoch[0], appEpoch[1], appEpoch[2] + 27),
      new Date(),
      new Date(appEpoch[0] + 1, appEpoch[1], appEpoch[2]),
    ];
    for (const sample of sampleDates) {
      const ctx = {
        EPOCH: appEpoch,
        Date: class extends Date {
          constructor(...args) {
            super(...(args.length ? args : [sample.getTime()]));
          }
          static UTC(...args) { return Date.UTC(...args); }
        },
        Math,
      };
      const clientDay = vm.runInNewContext(`${dayNoMatch[0]}; dayNo();`, ctx);
      const serverDay = puzzleDay(sample);
      if (clientDay !== serverDay) {
        fail.push(`puzzleDay(${sample.toISOString().slice(0, 10)}) returned ${serverDay}, but app.js dayNo() returned ${clientDay}. Keep both formulas identical.`);
      }
    }
  }
}

if (fail.length) {
  console.error("epoch-single-source: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log(`epoch-single-source: ok (EPOCH=${JSON.stringify(appEpoch)}, server/epoch.js matches app.js dayNo())`);
