import test from "node:test";
import assert from "node:assert/strict";
import { composeRecord, validLegacy, validResult } from "./stats.js";

test("a saved win shows up as history, streak and distribution", () => {
  const rec = composeRecord(
    [{ puzzle_day: 28, stars: 7, zones: [2, 3, 2] }],
    [],
    28
  );
  assert.equal(rec.stats.played, 1);
  assert.equal(rec.stats.streak, 1);
  assert.equal(rec.stats.best, 1);
  assert.equal(rec.stats.dist[7], 1);
  assert.equal(rec.history[0].stars, 7);
  assert.equal(rec.winRate, 1);
});

test("a miss breaks the streak and a later win starts again at one", () => {
  const rec = composeRecord(
    [
      { puzzle_day: 5, stars: 4 },
      { puzzle_day: 6, stars: 0 },
      { puzzle_day: 7, stars: 6 },
    ],
    [],
    7
  );
  assert.equal(rec.stats.streak, 1);
  assert.equal(rec.stats.best, 1);
  assert.equal(rec.stats.played, 3);
});

test("guest streak is kept when the account is empty", () => {
  const rec = composeRecord([], [{
    played: 12,
    stars_sum: 70,
    streak: 8,
    best: 8,
    last_day: 40,
    dist: [1, 0, 1, 0, 2, 2, 3, 2, 1, 0],
    badges: { "7": 33 },
  }], 40);
  assert.equal(rec.stats.streak, 8);
  assert.equal(rec.stats.best, 8);
  assert.equal(rec.stats.played, 12);
  assert.equal(rec.stats.dist[6], 3);
  assert.equal(rec.badges["7"], 33);
});

test("today's guest win extends yesterday's imported streak instead of replacing it", () => {
  const rec = composeRecord(
    [{ puzzle_day: 41, stars: 5, zones: [1, 2, 2] }],
    [{
      played: 10,
      stars_sum: 50,
      streak: 8,
      best: 8,
      last_day: 40,
      dist: [0, 0, 0, 1, 1, 2, 3, 2, 1, 0],
      badges: {},
    }],
    41
  );
  assert.equal(rec.stats.streak, 9);
  assert.equal(rec.stats.best, 9);
  assert.equal(rec.stats.played, 11);
  assert.equal(rec.stats.dist[5], 3);
  assert.equal(rec.history.length, 1);
});

test("two devices keep the longer streak and do not double the played count", () => {
  const rec = composeRecord([], [
    { played: 4, stars_sum: 20, streak: 4, best: 4, last_day: 10, dist: [0, 0, 0, 0, 1, 1, 1, 1, 0, 0], badges: {} },
    { played: 20, stars_sum: 100, streak: 15, best: 15, last_day: 30, dist: [0, 1, 1, 1, 2, 3, 4, 4, 3, 1], badges: { "14": 29 } },
  ], 30);
  assert.equal(rec.stats.streak, 15);
  assert.equal(rec.stats.best, 15);
  assert.equal(rec.stats.played, 20);
});

test("a stale guest streak does not show as live", () => {
  const rec = composeRecord([], [{
    played: 3, stars_sum: 9, streak: 3, best: 3, last_day: 4,
    dist: [0, 1, 1, 1, 0, 0, 0, 0, 0, 0], badges: {},
  }], 40);
  assert.equal(rec.stats.streak, 0);
  assert.equal(rec.stats.best, 3);
});

test("result and legacy payloads are rejected when they are nonsense", () => {
  assert.equal(validResult({ day: 0, stars: 3 }), null);
  assert.equal(validResult({ day: 4, stars: 12 }), null);
  assert.deepEqual(validResult({ day: 4, stars: 7, guided: true, zones: [3, 1, 9] }), {
    day: 4, stars: 7, guided: true, zones: [3, 1, 3],
  });
  assert.equal(validLegacy({ stats: { played: 2, dist: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }), null);
  const ok = validLegacy({
    importId: "device-abc123",
    stats: { played: 2, starsSum: 8, streak: 2, best: 2, lastDay: 9, dist: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0] },
    badges: {},
  });
  assert.equal(ok.importId, "device-abc123");
  assert.equal(ok.played, 2);
});
