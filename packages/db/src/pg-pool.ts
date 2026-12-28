import pg from "pg";
import { readPoolMax, readPoolMin } from "./pool.js";
import type { DbPool, DbClient, QueryResult } from "./_test_hooks.js";

function convertRows(
  pgRows: readonly Record<string, unknown>[],
): readonly Record<string, unknown>[] {
  const result: Record<string, unknown>[] = [];
  for (const row of pgRows) {
    const converted: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      converted[key] = value;
    }
    result.push(converted);
  }
  return result;
}

export function pgPoolConfig(
  connectionString: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): pg.PoolConfig {
  return {
    connectionString,
    max: readPoolMax(env),
    min: readPoolMin(env),
  };
}

export function createPgPool(connectionString: string): DbPool {
  return adaptPgPool(new pg.Pool(pgPoolConfig(connectionString)));
}

export function adaptPgPool(pool: pg.Pool): DbPool {
  const open = new Set<Promise<void>>();
  pool.on("connect", (client: pg.PoolClient): void => {
    const closed = new Promise<void>((resolve) => {
      client.once("end", (): void => {
        open.delete(closed);
        resolve();
      });
    });
    open.add(closed);
  });

  return {
    connect: async (): Promise<DbClient> => {
      const client = await pool.connect();
      return {
        query: async (
          text: string,
          values?: readonly unknown[],
        ): Promise<QueryResult> => {
          const mutableValues = values !== undefined ? [...values] : undefined;
          const result = await client.query(text, mutableValues);
          return {
            rows: convertRows(result.rows),
            rowCount: result.rowCount,
          };
        },
        release: (): void => {
          client.release();
        },
      };
    },
    query: async (
      text: string,
      values?: readonly unknown[],
    ): Promise<QueryResult> => {
      const mutableValues = values !== undefined ? [...values] : undefined;
      const result = await pool.query(text, mutableValues);
      return {
        rows: convertRows(result.rows),
        rowCount: result.rowCount,
      };
    },
    end: async (): Promise<void> => {
      await pool.end();
      await Promise.all(open);
    },
  };
}
