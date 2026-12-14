/* Serves the game and the player API. Guest play never has to call this;
   signed-in results are stored for the session's own user only. */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ready, query } from "./db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const port = Number(process.env.PORT || 8080);
const EPOCH = Date.UTC(2026, 10, 17);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

await ready();
const { auth, ensureAuthSchema, publicProviders } = await import("./auth.js");
const { fromNodeHeaders, toNodeHandler } = await import("better-auth/node");
const { composeRecord, validLegacy, validResult } = await import("./stats.js");
await ensureAuthSchema();

const authHandler = toNodeHandler(auth);

function serverToday() {
  const d = new Date();
  return Math.max(1, Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 864e5) + 1);
}

function clampToday(value) {
  const server = serverToday();
  const today = Math.floor(Number(value));
  if (!Number.isFinite(today) || Math.abs(today - server) > 1) return server;
  return today;
}

function send(res, status, body, headers = {}) {
  const json = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(json);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100000) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("bad json"), { status: 400 });
  }
}

async function sessionUser(req) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session || !session.user || !session.user.id) return null;
  return { id: session.user.id, email: session.user.email || "", name: session.user.name || "" };
}

async function loadRecord(userId, today) {
  const results = await query(
    "select puzzle_day, stars, guided, zones from player_result where user_id = $1 order by puzzle_day",
    [userId]
  );
  const imports = await query(
    "select played, stars_sum, streak, best, last_day, dist, badges from player_import where user_id = $1",
    [userId]
  );
  const record = composeRecord(results.map((row) => ({
    puzzle_day: Number(row.puzzle_day),
    stars: Number(row.stars),
    guided: row.guided === true || row.guided === "t" || row.guided === "true",
    zones: Array.isArray(row.zones) ? row.zones : [],
  })), imports.map((row) => ({
    played: Number(row.played),
    stars_sum: Number(row.stars_sum),
    streak: Number(row.streak),
    best: Number(row.best),
    last_day: Number(row.last_day),
    dist: Array.isArray(row.dist) ? row.dist : [],
    badges: row.badges && typeof row.badges === "object" ? row.badges : {},
  })), today);
  return record;
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { ok: true });
  }
  if (req.method === "GET" && url.pathname === "/api/me") {
    const user = await sessionUser(req);
    return send(res, 200, { user, providers: publicProviders() });
  }
  if (url.pathname === "/api/record" && req.method === "GET") {
    const user = await sessionUser(req);
    if (!user) return send(res, 401, { error: "Sign in to see a saved record." });
    const today = clampToday(url.searchParams.get("today"));
    return send(res, 200, { user, ...(await loadRecord(user.id, today)) });
  }
  if (url.pathname === "/api/sync" && req.method === "POST") {
    const user = await sessionUser(req);
    if (!user) return send(res, 401, { error: "Sign in to save a record." });
    const body = await readJson(req);
    const today = clampToday(body.today);
    const legacy = validLegacy(body.legacy);
    const result = validResult(body.result);
    if (legacy) {
      await query(
        `insert into player_import (user_id, import_id, played, stars_sum, streak, best, last_day, dist, badges)
         values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
         on conflict (user_id, import_id) do update set
           played = excluded.played,
           stars_sum = excluded.stars_sum,
           streak = excluded.streak,
           best = excluded.best,
           last_day = excluded.last_day,
           dist = excluded.dist,
           badges = excluded.badges`,
        [user.id, legacy.importId, legacy.played, legacy.starsSum, legacy.streak, legacy.best, legacy.lastDay,
          JSON.stringify(legacy.dist), JSON.stringify(legacy.badges)]
      );
    }
    if (result) {
      await query(
        `insert into player_result (user_id, puzzle_day, stars, guided, zones)
         values ($1, $2, $3, $4, $5::jsonb)
         on conflict (user_id, puzzle_day) do update set
           stars = greatest(player_result.stars, excluded.stars),
           guided = player_result.guided or excluded.guided,
           zones = case when excluded.stars >= player_result.stars then excluded.zones else player_result.zones end`,
        [user.id, result.day, result.stars, result.guided, JSON.stringify(result.zones)]
      );
    }
    return send(res, 200, { user, ...(await loadRecord(user.id, today)) });
  }
  return send(res, 404, { error: "Not found" });
}

function safeFile(pathname) {
  const decoded = decodeURIComponent(pathname);
  const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  if (rel.includes("\0")) return null;
  const top = rel.split("/")[0];
  if (top === "server" || top === "data" || top === "node_modules" || top === "migrations" || top.startsWith(".")) return null;
  const file = path.resolve(root, rel);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  return file;
}

async function handleStatic(res, pathname) {
  const file = safeFile(pathname);
  if (!file) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  let target = file;
  try {
    const info = await stat(target);
    if (info.isDirectory()) target = path.join(target, "index.html");
    await stat(target);
  } catch {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const type = TYPES[path.extname(target)] || "application/octet-stream";
  res.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
  createReadStream(target).pipe(res);
}

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname.startsWith("/api/auth/")) return authHandler(req, res);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      res.end("Method not allowed");
      return;
    }
    await handleStatic(res, url.pathname);
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) send(res, status, { error: status === 500 ? "Something went wrong." : err.message });
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Glamdle listening on http://127.0.0.1:${port}`);
});
