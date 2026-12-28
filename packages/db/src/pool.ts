import { getCreatePool } from "./_test_hooks.js";
import type { DbPool } from "./_test_hooks.js";

const DEFAULT_POOL_MAX = 5;

const DEFAULT_POOL_MIN = 0;

let _pool: DbPool | undefined;

function readPoolSize(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
  unset: number,
  least: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw === "") {
    return unset;
  }
  const parsed = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (Number.isNaN(parsed) || parsed < least) {
    throw new Error(
      `DB_POOL_SIZE_INVALID: ${name} must be a whole number of at least ${String(least)}, got ${JSON.stringify(raw)}`,
    );
  }
  return parsed;
}

export function readPoolMax(
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  return readPoolSize(env, "POOL_MAX", DEFAULT_POOL_MAX, 1);
}

export function readPoolMin(
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  const min = readPoolSize(env, "POOL_MIN", DEFAULT_POOL_MIN, 0);
  const max = readPoolMax(env);
  if (min > max) {
    throw new Error(
      `DB_POOL_SIZE_INVALID: POOL_MIN ${String(min)} exceeds the pool's max of ${String(max)}`,
    );
  }
  return min;
}

export function getPool(
  connectionString?: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): DbPool {
  if (_pool !== undefined) {
    return _pool;
  }
  const url = connectionString ?? env["DATABASE_URL"];
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL environment variable is not set");
  }
  _pool = getCreatePool()(url);
  return _pool;
}

export async function closePool(): Promise<void> {
  if (_pool !== undefined) {
    await _pool.end();
    _pool = undefined;
  }
}

export function resetPool(): void {
  _pool = undefined;
}
