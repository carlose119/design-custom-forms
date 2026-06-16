import { drizzle } from "drizzle-orm/mysql2";
import * as mysql2 from "mysql2/promise";
import * as schema from "./schema/index";

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

/**
 * Creates a Drizzle ORM client backed by a mysql2 connection pool.
 * Call once at startup; pass the returned handle ONLY to packages/db internals.
 * packages/db/index.ts must NOT re-export this handle.
 */
export function createDbClient(config: DbConfig) {
  const pool = mysql2.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    waitForConnections: true,
    connectionLimit: 10,
  });

  return drizzle(pool, { schema, mode: "default" });
}

export type DbClient = ReturnType<typeof createDbClient>;
