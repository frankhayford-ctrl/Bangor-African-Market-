import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { seedIfEmpty } from "./seed";

type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

type DbGlobal = {
  __bamPool?: pg.Pool;
  __bamLocal?: Promise<PGlite>;
  __bamSeeded?: boolean;
  __bamSeeding?: Promise<void>;
};

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const g = globalThis as typeof globalThis & DbGlobal;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const rows = await query<T>(text, params);
  if (!g.__bamSeeded) {
    g.__bamSeeding ??= seedIfEmpty(query).then(() => {
      g.__bamSeeded = true;
    });
    await g.__bamSeeding;
  }
  return rows;
}

async function query<T>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    g.__bamPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await g.__bamPool.query(text, params)).rows as T[];
  }
  g.__bamLocal ??= startLocal().catch((error: unknown) => {
    g.__bamLocal = undefined;
    throw error;
  });
  return (await (await g.__bamLocal).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

export function isSampleDataMode(): boolean {
  return (process.env.DATABASE_URL?.trim() ?? "") === "";
}

async function ensureReady(): Promise<void> {
  if (g.__bamSeeded) return;
  await sql("select 1 as ok");
}

export async function withTransaction<T>(fn: (run: QueryFn) => Promise<T>): Promise<T> {
  await ensureReady();
  if (databaseUrl !== "") {
    g.__bamPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await g.__bamPool.connect();
    try {
      await client.query("begin");
      const run = (async (text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows) as QueryFn;
      const result = await fn(run);
      await client.query("commit");
      return result;
    } catch (error) {
      try {
        await client.query("rollback");
      } catch {
        // The original error is the one the caller needs.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  const local = g.__bamLocal;
  if (!local) {
    throw new Error("Local database is not ready");
  }
  const db = await local;
  return db.transaction(async (tx) => {
    const run = (async (text: string, params: unknown[] = []) =>
      (await tx.query(text, params)).rows) as QueryFn;
    return fn(run);
  });
}

export type { QueryFn };
