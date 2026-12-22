import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { puzzleDay } from "./epoch.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function startServer(dir, port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["server/index.js"], {
      cwd: root,
      env: { ...process.env, PORT: String(port), GLAMDLE_DATA_DIR: dir, DATABASE_URL: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("server did not start\n" + log));
    }, 20000);
    child.stdout.on("data", (buf) => {
      log += buf.toString();
      if (log.includes("listening")) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.stderr.on("data", (buf) => { log += buf.toString(); });
    child.on("exit", (code) => {
      if (code) reject(new Error("server exited " + code + "\n" + log));
    });
  });
}

test("sign-up saves a finished day and a second session sees it", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "glamdle-"));
  const port = 8123;
  const base = `http://127.0.0.1:${port}`;
  const child = await startServer(dir, port);
  try {
    const health = await fetch(base + "/api/health");
    assert.equal(health.status, 200);

    const signUp = await fetch(base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ email: "ada@example.com", password: "correct-horse", name: "Ada" }),
    });
    assert.equal(signUp.status, 200);
    const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    assert.match(cookie, /session_token=/);

    const today = puzzleDay();
    const yesterday = Math.max(1, today - 1);
    const legacy = {
      importId: "device-http-test",
      stats: { played: 4, starsSum: 16, streak: 4, best: 4, lastDay: yesterday, dist: [0, 0, 0, 0, 2, 1, 1, 0, 0, 0] },
      badges: { "3": Math.max(1, today - 8) },
    };
    const synced = await fetch(base + "/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, cookie },
      body: JSON.stringify({
        today,
        legacy,
        result: { day: today, stars: 6, guided: false, zones: [2, 2, 2] },
      }),
    });
    const first = await synced.json();
    assert.equal(synced.status, 200);
    assert.equal(first.stats.streak, 5);
    assert.equal(first.stats.best, 5);
    assert.equal(first.history[0].stars, 6);
    assert.ok(first.stats.played >= 5);

    const signIn = await fetch(base + "/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ email: "ada@example.com", password: "correct-horse" }),
    });
    assert.equal(signIn.status, 200);
    const cookie2 = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const again = await fetch(`${base}/api/record?today=${today}`, { headers: { cookie: cookie2 } });
    const second = await again.json();
    assert.equal(again.status, 200);
    assert.equal(second.user.email, "ada@example.com");
    assert.equal(second.stats.streak, 5);
    assert.equal(second.history[0].day, today);
    assert.equal(second.history[0].stars, 6);

    const worse = await fetch(base + "/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, cookie: cookie2 },
      body: JSON.stringify({ today, result: { day: today, stars: 0, zones: [0, 0, 0] } }),
    });
    const kept = await worse.json();
    assert.equal(worse.status, 200);
    assert.equal(kept.history[0].stars, 6);
    assert.equal(kept.stats.streak, 5);

    const guest = await fetch(base + "/api/me");
    const nobody = await guest.json();
    assert.equal(nobody.user, null);

    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Save your streak/);

    for (const blocked of ["/server/auth.js", "/migrations/0001_auth.sql", "/scripts/check.mjs", "/.gitignore"]) {
      const res = await fetch(base + blocked);
      assert.equal(res.status, 403, `expected 403 for ${blocked}`);
    }
  } finally {
    child.kill();
    await rm(dir, { recursive: true, force: true });
  }
});
