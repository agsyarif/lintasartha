import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { getEnv } from "../env";

export type Db = NodePgDatabase;

const g = globalThis as { __lintasPool?: Pool; __lintasDb?: Db };

// Satu pool per proses (aman untuk hot reload dev). Selalu memakai DATABASE_URL (role app_user).
export function getPool(): Pool {
  g.__lintasPool ??= new Pool({ connectionString: getEnv().DATABASE_URL, max: 10 });
  return g.__lintasPool;
}

export function getDb(): Db {
  g.__lintasDb ??= drizzle(getPool());
  return g.__lintasDb;
}
