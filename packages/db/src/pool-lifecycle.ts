import { tryAsync, trySync } from "@councilalerts/shared";
import type { DecodeErr, DecodeOk } from "@councilalerts/shared";

import type { DbClient, DbPool } from "./_test_hooks.js";

export async function withPooledClient<T>(
  pool: DbPool,
  fn: (client: DbClient) => Promise<T>,
): Promise<DecodeOk<T> | DecodeErr> {
  const connectResult = await tryAsync<DbClient>(() => pool.connect());
  if (!connectResult.ok) return connectResult;
  const client = connectResult.value;

  const fnResult = await tryAsync<T>(() => fn(client));

  const releaseResult = trySync(() => {
    client.release();
  });
  if (!releaseResult.ok && fnResult.ok) {
    return releaseResult;
  }
  return fnResult;
}
