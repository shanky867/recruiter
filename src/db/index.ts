import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type AppDatabase = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __pesuPoolClient?: postgres.Sql;
  __pesuAdminDb?: AppDatabase;
};

function getPoolUrl(): string {
  const url = process.env.DATABASE_POOL_URL ?? process.env.DATABASE_DIRECT_URL;
  if (!url) {
    throw new Error("DATABASE_POOL_URL (or DATABASE_DIRECT_URL) is not configured");
  }
  return url;
}

/** Lazy-initialized Postgres.js client over Supavisor (`prepare: false`). */
export function getPoolClient(): postgres.Sql {
  if (!globalForDb.__pesuPoolClient) {
    globalForDb.__pesuPoolClient = postgres(getPoolUrl(), {
      prepare: false,
      // Supavisor transaction pooler deadlocks on pipelined queries in postgres.js v4
      max_pipeline: 1,
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
    });
  }
  return globalForDb.__pesuPoolClient;
}

/**
 * Privileged database handle (`postgres` role). Use ONLY for narrowly scoped
 * system operations (question draw snapshots, audit inserts, rate limits, Super-Admin).
 */
export function getDbAdmin(): AppDatabase {
  if (!globalForDb.__pesuAdminDb) {
    globalForDb.__pesuAdminDb = drizzle(getPoolClient(), { schema });
  }
  return globalForDb.__pesuAdminDb;
}

export const dbAdmin: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const instance = getDbAdmin();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export interface TransactionExecutor {
  transaction<T>(fn: (tx: AppDatabase) => Promise<T>): Promise<T>;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Default RLS-enforced database context. Sets Postgres role to `authenticated`
 * and populates `request.jwt.claim.sub` with `effectiveUserId` inside a transaction
 * so Supabase RLS policies independently enforce every query.
 */
export async function withUserContext<T>(
  effectiveUserId: string,
  fn: (tx: AppDatabase) => Promise<T>,
  executor?: TransactionExecutor,
): Promise<T> {
  if (!UUID_RE.test(effectiveUserId)) {
    throw new Error("Invalid effectiveUserId passed to withUserContext");
  }

  const runner = executor ?? getDbAdmin();
  return runner.transaction(async (tx) => {
    await tx.execute(sql`set local role authenticated`);
    await tx.execute(
      sql`select set_config('request.jwt.claim.sub', ${effectiveUserId}, true)`,
    );
    await tx.execute(
      sql`select set_config('request.jwt.claim.role', 'authenticated', true)`,
    );
    return fn(tx);
  });
}

/**
 * Anonymous RLS-enforced database context for public club & drive pages.
 */
export async function withAnonContext<T>(
  fn: (tx: AppDatabase) => Promise<T>,
  executor?: TransactionExecutor,
): Promise<T> {
  const runner = executor ?? getDbAdmin();
  return runner.transaction(async (tx) => {
    await tx.execute(sql`set local role anon`);
    await tx.execute(sql`select set_config('request.jwt.claim.sub', '', true)`);
    await tx.execute(
      sql`select set_config('request.jwt.claim.role', 'anon', true)`,
    );
    return fn(tx);
  });
}
