import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url).pathname;
const read = (p) => readFileSync(root + p, "utf8");
const app = read("app.js");

const num = (name) => {
  const m = app.match(new RegExp(`^var ${name} = (\\d+);`, "m"));
  if (!m) throw new Error(`game-rules-copy: app.js no longer has "var ${name} = <number>;". Update scripts/checks/game-rules-copy.mjs to read it from its new home.`);
  return Number(m[1]);
};
const TRIES = num("TRIES");
const PASS = num("PASS");
const STAR = num("STAR");
const BONUS_EVERY = num("BONUS_EVERY");
const BADGES = vm.runInNewContext(app.match(/^var BADGES = (\[[^\]]*\]);/m)[1]);
const ZONES = vm.runInNewContext(app.match(/^var ZONES = (\[[\s\S]*?\n\]);/m)[1]);

const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const ordinal = (n) => n + (["th", "st", "nd", "rd"][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10]);
const list = (a) => a.slice(0, -1).join(", ") + " and " + a.at(-1);

const taps = (zone, weekday) => zone.dropsFor(weekday);
const [lips, blush, eyes] = ZONES;
const weekdayTaps = (zone) => [taps(zone, 1), taps(zone, 3), taps(zone, 6)];
const consistent = (zone) => taps(zone, 1) === taps(zone, 2) && [3, 4, 5].every((d) => taps(zone, d) === taps(zone, 3)) && taps(zone, 0) === taps(zone, 6);

const fail = [];
if (!consistent(lips) || !consistent(eyes) || weekdayTaps(lips).join() !== weekdayTaps(eyes).join()) {
  fail.push("lips and eyes no longer share one Mon-Tue / Wed-Fri / weekend tap pattern. Update the sentence in how-to-play.html and teach this check the new pattern.");
}
if (![0, 1, 2, 3, 4, 5, 6].every((d) => taps(blush, d) === taps(blush, 1))) {
  fail.push("blush taps now vary by weekday. Update the sentence in how-to-play.html and teach this check the new pattern.");
}
const [mon, wed, wknd] = weekdayTaps(lips);

const expect = {
  "index.html": [
    `You get ${TRIES} checks per zone. <b>${PASS}%</b> or more is a pass`,
    `<b>${STAR}%</b> earns`,
    `t-star" style="left:${STAR}%"`,
    `t-pass" style="left:${PASS}%"`,
  ],
  "how-to-play.html": [
    `You get ${words[TRIES]} checks per zone.`,
    `Pass (${PASS}% or more)`,
    `Close (${STAR}% or more)`,
    `Blush always takes ${taps(blush, 1)} taps.`,
    `Lips and eyeshadow take ${mon} taps on Monday and Tuesday, ${wed} from Wednesday to Friday, and ${wknd} at the weekend.`,
    `Streaks of ${list(BADGES)} days earn a badge`,
    `Every ${ordinal(BONUS_EVERY)} day in a row`,
    `${words[ZONES.length].replace(/^./, (c) => c.toUpperCase())} zones make ${words[ZONES.length * 3]} stars a day`,
  ],
  "README.md": [`${words[TRIES]} checks per zone`, `${PASS}% or more`],
};

for (const [file, phrases] of Object.entries(expect)) {
  const text = read(file);
  for (const phrase of phrases) {
    if (!text.includes(phrase)) fail.push(`${file} should contain "${phrase}". app.js owns the rule; edit ${file} to match it.`);
  }
}

if (fail.length) {
  console.error("game-rules-copy: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log(`game-rules-copy: ok (checks=${TRIES}, pass=${PASS}%, star=${STAR}%, badges=${BADGES}, bonus every ${BONUS_EVERY}, taps ${mon}/${wed}/${wknd} match index.html, how-to-play.html, README.md)`);
