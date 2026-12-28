import { getPool } from "./pool.js";
import type { QueryResult } from "./_test_hooks.js";

export interface SchemaQueryExecutor {
  query(text: string, values?: readonly unknown[]): Promise<QueryResult>;
}

export interface SchemaFeatures {
  readonly tables: readonly string[];
  readonly columns: readonly (readonly [string, string])[];
}

const TABLE_PRESENCE_QUERY: string =
  "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1";

const COLUMN_PRESENCE_QUERY: string =
  "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2";

export async function assertSchemaFeatures(
  features: SchemaFeatures,
  connectionString?: string,
  executor?: SchemaQueryExecutor,
): Promise<void> {
  const pool: SchemaQueryExecutor =
    executor !== undefined ? executor : getPool(connectionString);
  for (const table of features.tables) {
    const result = await pool.query(TABLE_PRESENCE_QUERY, [table]);

    if (result.rowCount === 0) {
      throw new Error(
        `Schema-version check failed: required table '${table}' is not present in the public schema. ` +
          "The deployed code expects a schema that has not yet been migrated, " +
          "or a migration has dropped a table the deployed code still queries. " +
          "Rebuild the container against the current code or run `make migrate`.",
      );
    }
  }
  for (const [table, column] of features.columns) {
    const result = await pool.query(COLUMN_PRESENCE_QUERY, [table, column]);
    if (result.rowCount === 0) {
      throw new Error(
        `Schema-version check failed: required column ${table}.'${column}' is not present. ` +
          "The deployed code expects a schema that has not yet been migrated. " +
          "Rebuild the container or run `make migrate`.",
      );
    }
  }
}
