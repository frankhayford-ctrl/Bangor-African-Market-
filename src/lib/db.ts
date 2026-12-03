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
  return databaseUrl === "";
}

export type { QueryFn };
