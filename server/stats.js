/* Pure score math. The browser still decides a day's stars; this only folds
   saved days and guest imports into the record a signed-in player sees. */

export const DIST_LEN = 10;

export function emptyDist() {
  return Array.from({ length: DIST_LEN }, () => 0);
}

export function liveStreak(streak, lastDay, today) {
  if (!streak || streak < 1) return 0;
  if (lastDay === today || lastDay === today - 1) return streak;
  return 0;
}

function asDist(dist) {
  const out = emptyDist();
  if (!Array.isArray(dist)) return out;
  for (let i = 0; i < DIST_LEN; i++) {
    const n = Math.floor(Number(dist[i]));
    out[i] = Number.isFinite(n) && n > 0 ? n : 0;
  }
  return out;
}

function winDaysFromImport(row) {
  const streak = Math.max(0, Math.floor(Number(row.streak) || 0));
  const last = Math.floor(Number(row.lastDay ?? row.last_day) || 0);
  if (streak < 1 || last < 1) return [];
  const days = [];
  for (let d = last - streak + 1; d <= last; d++) if (d >= 1) days.push(d);
  return days;
}

/** Longest run of consecutive day numbers. */
function longestRun(days) {
  const sorted = [...new Set(days)].filter((d) => d >= 1).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const d of sorted) {
    run = prev === d - 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return best;
}

function walkStreak(winSet, lossSet, today) {
  let day = today;
  if (!winSet.has(day)) {
    if (lossSet.has(day)) return 0;
    day = today - 1;
  }
  let streak = 0;
  while (day >= 1 && winSet.has(day) && !lossSet.has(day)) {
    streak++;
    day--;
  }
  return streak;
}

/**
 * @param {Array<{puzzle_day:number,stars:number,guided?:boolean,zones?:number[]}>} results
 * @param {Array<{import_id?:string,played:number,stars_sum:number,streak:number,best:number,last_day:number,dist:number[],badges?:object}>} imports
 * @param {number} today
 */
export function composeRecord(results, imports, today) {
  const rows = (results || []).map((r) => ({
    day: Math.floor(Number(r.puzzle_day)),
    stars: Math.max(0, Math.min(9, Math.floor(Number(r.stars) || 0))),
    guided: !!r.guided,
    zones: Array.isArray(r.zones) ? r.zones.map((n) => Math.max(0, Math.min(3, Math.floor(Number(n) || 0)))) : [],
  })).filter((r) => r.day >= 1);

  const byDay = new Map();
  for (const r of rows) byDay.set(r.day, r);

  const winSet = new Set();
  const lossSet = new Set();
  for (const r of byDay.values()) {
    if (r.stars > 0) winSet.add(r.day);
    else lossSet.add(r.day);
  }

  const guest = imports || [];
  for (const im of guest) {
    for (const d of winDaysFromImport({ streak: im.streak, lastDay: im.last_day })) {
      if (!lossSet.has(d)) winSet.add(d);
    }
  }

  const streak = walkStreak(winSet, lossSet, today);
  let best = longestRun([...winSet]);
  for (const im of guest) best = Math.max(best, Math.max(0, Math.floor(Number(im.best) || 0)));

  const newestGuest = guest.reduce((m, im) => Math.max(m, Math.floor(Number(im.last_day) || 0)), 0);
  const fullest = guest.reduce((m, im) => (Math.floor(Number(im.played) || 0) > Math.floor(Number(m?.played) || 0) ? im : m), null);

  let played = Math.max(
    fullest ? Math.floor(Number(fullest.played) || 0) : 0,
    byDay.size
  );
  let starsSum = fullest ? Math.max(0, Math.floor(Number(fullest.stars_sum) || 0)) : 0;
  const dist = fullest ? asDist(fullest.dist) : emptyDist();

  if (!fullest) {
    played = byDay.size;
    starsSum = 0;
    for (const r of byDay.values()) {
      starsSum += r.stars;
      dist[r.stars]++;
    }
  } else {
    for (const r of byDay.values()) {
      if (r.day > newestGuest) {
        played++;
        starsSum += r.stars;
        dist[r.stars]++;
      }
    }
    /* A saved day that is newer than the fullest guest record but not newer
       than every guest last-day is already inside `played` via byDay.size
       when that is larger. The increment above only adds days after the
       newest guest win, which the fullest record may not include. */
    if (byDay.size > played) played = byDay.size;
  }

  const badges = {};
  for (const im of guest) {
    const b = im.badges && typeof im.badges === "object" ? im.badges : {};
    for (const k of Object.keys(b)) badges[k] = b[k];
  }

  const wins = dist.reduce((n, c, i) => n + (i > 0 ? c : 0), 0);
  const history = [...byDay.values()].sort((a, b) => b.day - a.day).map((r) => ({
    day: r.day,
    stars: r.stars,
    guided: r.guided,
    zones: r.zones,
  }));

  const lastDay = streak > 0
    ? (winSet.has(today) ? today : today - 1)
    : newestGuest;

  return {
    stats: {
      played,
      starsSum,
      streak,
      best: Math.max(best, streak),
      lastDay: streak > 0 ? (winSet.has(today) ? today : today - 1) : lastDay,
      dist,
    },
    badges,
    wins,
    winRate: played ? wins / played : 0,
    history,
  };
}

export function validResult(body) {
  if (!body || typeof body !== "object") return null;
  const day = Math.floor(Number(body.day));
  const stars = Math.floor(Number(body.stars));
  if (!Number.isFinite(day) || day < 1 || day > 100000) return null;
  if (!Number.isFinite(stars) || stars < 0 || stars > 9) return null;
  const zones = Array.isArray(body.zones) ? body.zones.slice(0, 3).map((n) => {
    const v = Math.floor(Number(n));
    return Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : 0;
  }) : [];
  return { day, stars, guided: !!body.guided, zones };
}

export function validLegacy(body) {
  if (!body || typeof body !== "object") return null;
  const stats = body.stats;
  if (!stats || typeof stats !== "object" || !Array.isArray(stats.dist) || stats.dist.length < DIST_LEN) return null;
  const played = Math.floor(Number(stats.played) || 0);
  if (played < 1) return null;
  const importId = typeof body.importId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(body.importId)
    ? body.importId
    : null;
  if (!importId) return null;
  return {
    importId,
    played: Math.min(played, 100000),
    starsSum: Math.max(0, Math.min(1000000, Math.floor(Number(stats.starsSum) || 0))),
    streak: Math.max(0, Math.min(100000, Math.floor(Number(stats.streak) || 0))),
    best: Math.max(0, Math.min(100000, Math.floor(Number(stats.best) || 0))),
    lastDay: Math.max(0, Math.min(100000, Math.floor(Number(stats.lastDay) || 0))),
    dist: asDist(stats.dist),
    badges: body.badges && typeof body.badges === "object" ? body.badges : {},
  };
}
