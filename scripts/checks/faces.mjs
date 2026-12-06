import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url).pathname;
const IMAGE = { w: 864, h: 1152 };

const PINNED = [
  ["faces/face1.webp", "Olive skin, long dark waves", "light-medium"],
  ["faces/face2.webp", "Deep brown skin, high ponytail", "deep"],
  ["faces/face3.webp", "Fair skin with freckles, blonde bob", "fair"],
  ["faces/face4.webp", "Light skin, sleek dark hair", "light"],
  ["faces/face5.webp", "Tan skin, slicked-back dark hair", "medium-tan"],
  ["faces/face6.webp", "Golden-brown skin, long curls", "medium"],
  ["faces/face7.webp", "Fair skin with freckles, long red waves", "fair"],
  ["faces/face8.webp", "Light olive skin, long straight black hair", "light"],
];
const DEPTHS = ["fair", "light", "light-medium", "medium", "medium-tan", "tan", "deep", "very-deep"];

const ctx = vm.createContext({});
vm.runInContext(readFileSync(root + "faces.js", "utf8") + ";this.FACES=FACES", ctx);
const FACES = ctx.FACES;
const fail = [];

function webpSize(buf) {
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8 ") return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") {
    const b = buf.readUInt32LE(21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  if (kind === "VP8X") return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  return [0, 0];
}

PINNED.forEach(([src, name, depth], i) => {
  const f = FACES[i];
  if (!f || f.src !== src || f.name !== name || f.depth !== depth) {
    fail.push(`FACES[${i}] must stay ${src} "${name}". Played days index FACES by position, so reordering or editing 1-8 changes past puzzles. Move the change to a new entry at the END of FACES.`);
  }
});

FACES.forEach((f, i) => {
  const at = `FACES[${i}] (${f.src})`;
  const [w, h] = webpSize(readFileSync(root + f.src));
  if (w !== IMAGE.w || h !== IMAGE.h) fail.push(`${at} is ${w}x${h}; the coordinates in faces.js are ${IMAGE.w}x${IMAGE.h} photo pixels. Re-export the photo at that size or retrace the coordinates.`);
  if (!DEPTHS.includes(f.depth)) fail.push(`${at} has depth "${f.depth}"; use one of ${DEPTHS.join(", ")}.`);
  const [vx, vy, vw, vh] = f.view;
  if (vx < 0 || vy < 0 || vx + vw > IMAGE.w || vy + vh > IMAGE.h) fail.push(`${at} view [${f.view}] leaves the ${IMAGE.w}x${IMAGE.h} photo.`);
  if (!(f.mid > vx && f.mid < vx + vw)) fail.push(`${at} mid ${f.mid} is outside view x ${vx}..${vx + vw}.`);
  const inView = (p) => p[0] >= vx && p[0] <= vx + vw && p[1] >= vy && p[1] <= vy + vh;
  if (!f.lips.every(inView)) fail.push(`${at} has lip points outside view.`);
  for (const [side, onSide] of [["L", (x) => x < f.mid], ["R", (x) => x > f.mid]]) {
    const half = f[side];
    const lines = [...half.lash, ...half.brow];
    if (!lines.every(inView)) fail.push(`${at} ${side} lash/brow points are outside view.`);
    if (!lines.every((p) => onSide(p[0]))) fail.push(`${at} ${side} lash/brow points cross the mid line (${f.mid}). L is the viewer's left, R the right.`);
    if (!onSide(half.blush[0])) fail.push(`${at} ${side} blush centre x=${half.blush[0]} is on the wrong side of mid ${f.mid}.`);
  }
});

if (fail.length) {
  console.error("faces: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log(`faces: ok (${FACES.length} faces; 1-${PINNED.length} pinned, photos ${IMAGE.w}x${IMAGE.h}, zones inside view and on their side of mid)`);
