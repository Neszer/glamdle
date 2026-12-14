/* Kysely dialect so Better Auth can use the same embedded Postgres as the scores. */
import {
  CompiledQuery,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";

export function pgliteDialect(getClient) {
  return {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new LazyPGliteDriver(getClient),
    createQueryCompiler: () => new PostgresQueryCompiler(),
    createIntrospector: (db) => new PostgresIntrospector(db),
  };
}

class LazyPGliteDriver {
  constructor(getClient) {
    this.getClient = getClient;
    this.client = undefined;
    this.connection = undefined;
    this.queue = [];
  }
  async init() {
    this.client = await this.getClient();
  }
  async acquireConnection() {
    if (!this.client) this.client = await this.getClient();
    if (this.connection) {
      return new Promise((resolve) => this.queue.push(resolve));
    }
    this.connection = new PGliteConnection(this.client);
    return this.connection;
  }
  async releaseConnection(connection) {
    if (connection !== this.connection) throw new Error("Invalid connection");
    const next = this.queue.shift();
    if (!next) {
      this.connection = undefined;
      return;
    }
    next(this.connection);
  }
  async beginTransaction(conn, settings) {
    const sql = settings.isolationLevel
      ? `start transaction isolation level ${settings.isolationLevel}`
      : "begin";
    await conn.executeQuery(CompiledQuery.raw(sql));
  }
  async commitTransaction(conn) {
    await conn.executeQuery(CompiledQuery.raw("commit"));
  }
  async rollbackTransaction(conn) {
    await conn.executeQuery(CompiledQuery.raw("rollback"));
  }
  async destroy() {
    this.client = undefined;
    this.connection = undefined;
    this.queue = [];
  }
}

class PGliteConnection {
  constructor(client) {
    this.client = client;
  }
  async executeQuery(compiledQuery) {
    const result = await this.client.query(compiledQuery.sql, [...compiledQuery.parameters]);
    if (result.affectedRows) {
      return { numAffectedRows: BigInt(result.affectedRows), rows: result.rows };
    }
    return { rows: result.rows };
  }
  async *streamQuery(compiledQuery, chunkSize) {
    const result = await this.client.query(compiledQuery.sql, [...compiledQuery.parameters]);
    for (let i = 0; i < result.rows.length; i += chunkSize) {
      yield { rows: result.rows.slice(i, i + chunkSize) };
    }
  }
}
