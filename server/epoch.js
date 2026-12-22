import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = readFileSync(path.join(root, "app.js"), "utf8");
const match = appSource.match(/\bvar\s+EPOCH\s*=\s*\[\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})\s*\]/);
if (!match) {
  throw new Error('server/epoch.js: could not find `var EPOCH = [year, month, day]` in app.js');
}

export const EPOCH = [Number(match[1]), Number(match[2]), Number(match[3])];
const EPOCH_UTC = Date.UTC(EPOCH[0], EPOCH[1], EPOCH[2]);

export function puzzleDay(d = new Date()) {
  return Math.max(1, Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH_UTC) / 864e5) + 1);
}
