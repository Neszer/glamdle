import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const fail = [];

const serverDir = path.join(root, "server");
for (const name of readdirSync(serverDir).filter((f) => f.endsWith(".js") && !f.endsWith(".test.js")).sort()) {
  const rel = `server/${name}`;
  const src = read(rel);
  if (name !== "db.js") {
    if (/\bfrom\s+["']pg["']|\bimport\(\s*["']pg["']\s*\)|\bnew\s+Pool\s*\(/.test(src)) {
      fail.push(`${rel} opens its own pg Pool. Export and reuse getPool() from server/db.js so DATABASE_URL uses one pool.`);
    }
  }
  if (/better-auth\/db\/migration/.test(src) || /\brunMigrations\s*\(/.test(src) || /\bensureAuthSchema\b/.test(src)) {
    fail.push(`${rel} runs Better Auth schema migrations at runtime. Keep migrations/*.sql as the single schema source of truth and verify drift with this check.`);
  }
}

process.env.DATABASE_URL = "";
process.env.BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET || "check-only-secret-0123456789abcdef";
process.env.GROK_AUTH_CLIENT_ID = process.env.GROK_AUTH_CLIENT_ID || "check-client-id";
process.env.GROK_AUTH_CLIENT_SECRET = process.env.GROK_AUTH_CLIENT_SECRET || "check-client-secret";

const authMod = await import(pathToFileURL(path.join(serverDir, "auth.js")).href);
if (typeof authMod.createAuthConfig !== "function") {
  fail.push("server/auth.js must export createAuthConfig(database) so schema verification runs against the real Better Auth configuration.");
} else {
  const { PGlite } = await import("@electric-sql/pglite");
  const { getMigrations } = await import("better-auth/db/migration");
  const { pgliteDialect } = await import(pathToFileURL(path.join(serverDir, "pglite-dialect.js")).href);

  const pg = new PGlite();
  await pg.waitReady;
  try {
    const migDir = path.join(root, "migrations");
    const files = readdirSync(migDir).filter((n) => n.endsWith(".sql")).sort();
    for (const file of files) {
      const sql = readFileSync(path.join(migDir, file), "utf8");
      const stmts = sql.replace(/--[^\n]*/g, "").split(";").map((s) => s.trim()).filter(Boolean);
      for (const stmt of stmts) await pg.query(stmt);
    }

    const config = authMod.createAuthConfig({ dialect: pgliteDialect(() => pg), type: "postgres" });
    const plan = await getMigrations(config);
    if (plan.toBeCreated.length > 0 || plan.toBeAdded.length > 0) {
      const missingSql = (await plan.compileMigrations()).trim();
      fail.push(
        `migrations/*.sql is out of sync with Better Auth's schema (toBeCreated=${JSON.stringify(plan.toBeCreated.map((t) => t.table))}, toBeAdded=${JSON.stringify(plan.toBeAdded.map((t) => t.table))}). Add a SQL migration under migrations/:\n${missingSql}`
      );
    }
  } finally {
    await pg.close();
  }
}

if (fail.length) {
  console.error("db-pool-and-auth-schema: FAIL\n  " + fail.join("\n  "));
  process.exit(1);
}
console.log("db-pool-and-auth-schema: ok (single pg Pool in server/db.js; migrations/*.sql matches Better Auth schema)");
