/* Postgres when the host injects DATABASE_URL, otherwise a file-backed
   embedded Postgres so sign-in and scores work on this machine too. */
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const databaseUrl = process.env.DATABASE_URL && process.env.DATABASE_URL.trim();

export const usingPostgres = Boolean(databaseUrl);
export const dataDir = process.env.GLAMDLE_DATA_DIR
  ? path.resolve(process.env.GLAMDLE_DATA_DIR)
  : path.join(root, "data");

let pglite;
let pool;

function statements(sql) {
  return sql.replace(/--[^\n]*/g, "").split(";").map((s) => s.trim()).filter(Boolean);
}

async function applyMigrations(exec) {
  await exec("create table if not exists _migrations (name text primary key, applied_at timestamptz not null default current_timestamp)");
  const dir = path.join(root, "migrations");
  const files = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
  const doneRows = await exec("select name from _migrations", true);
  const done = new Set(doneRows.map((r) => r.name));
  for (const name of files) {
    if (done.has(name)) continue;
    const text = await readFile(path.join(dir, name), "utf8");
    for (const statement of statements(text)) await exec(statement);
    await exec("insert into _migrations (name) values ($1)", false, [name]);
  }
}

export async function ready() {
  if (pglite || pool) return;
  if (usingPostgres) {
    const { Pool } = await import("pg");
    pool = new Pool({ connectionString: databaseUrl });
    await applyMigrations(async (sql, isSelect, params) => {
      const res = await pool.query(sql, params);
      return isSelect ? res.rows : undefined;
    });
    return;
  }
  await mkdir(dataDir, { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  pglite = new PGlite(path.join(dataDir, "pglite"));
  await pglite.waitReady;
  await applyMigrations(async (sql, isSelect, params) => {
    const res = await pglite.query(sql, params);
    return isSelect ? res.rows : undefined;
  });
}

export function getPglite() {
  if (!pglite) throw new Error("Database is not ready");
  return pglite;
}

export function getPool() {
  if (!pool) throw new Error("Database is not ready");
  return pool;
}

export async function query(text, params = []) {
  if (usingPostgres) {
    const res = await pool.query(text, params);
    return res.rows;
  }
  const res = await pglite.query(text, params);
  return res.rows;
}

export async function closeDb() {
  if (pool) await pool.end();
  if (pglite) await pglite.close();
  pool = undefined;
  pglite = undefined;
}
