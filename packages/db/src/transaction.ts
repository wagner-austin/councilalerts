import { tryAsync } from "@councilalerts/shared";
import type { DecodeErr, DecodeOk } from "@councilalerts/shared";

import type { DbClient, DbPool } from "./_test_hooks.js";
import { withPooledClient } from "./pool-lifecycle.js";

export async function withTransaction<T>(
  pool: DbPool,
  fn: (client: DbClient) => Promise<T>,
): Promise<DecodeOk<T> | DecodeErr> {
  return withPooledClient(pool, async (client) => {
    const txResult = await tryAsync<T>(async () => {
      await client.query("BEGIN");
      const value = await fn(client);
      await client.query("COMMIT");
      return value;
    });

    if (!txResult.ok) {
      await tryAsync(() => client.query("ROLLBACK"));
      throw new Error(txResult.error, { cause: txResult.cause });
    }
    return txResult.value;
  });
}

export async function withTenantTransaction<T>(
  pool: DbPool,
  _tenantId: string,
  fn: (client: DbClient) => Promise<T>,
): Promise<DecodeOk<T> | DecodeErr> {
  return withTransaction(pool, fn);
}
