import { requireString } from "@councilalerts/shared";

import type { DbClient } from "./_test_hooks.js";

export async function withLocalSetting<T>(
  client: DbClient,
  settingName: string,
  value: string,
  statement: () => Promise<T>,
): Promise<T> {
  const previous = await client.query(
    "SELECT current_setting($1, TRUE) AS value",
    [settingName],
  );
  const rawPrevious = previous.rows[0]?.["value"];
  const restore =
    rawPrevious === null
      ? null
      : requireString(rawPrevious, `current_setting('${settingName}', TRUE)`);
  await client.query("SELECT set_config($1, $2, TRUE)", [settingName, value]);
  const result = await statement();
  await client.query("SELECT set_config($1, $2, TRUE)", [settingName, restore]);
  return result;
}

export async function withStatementTimeout<T>(
  client: DbClient,
  timeoutMs: number,
  statement: () => Promise<T>,
): Promise<T> {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error(
      `STATEMENT_TIMEOUT_INVALID: a statement bound must be a positive ` +
        `integer of milliseconds, got ${String(timeoutMs)}; zero would ` +
        `leave the statement unbounded.`,
    );
  }
  return await withLocalSetting(
    client,
    "statement_timeout",
    `${String(timeoutMs)}ms`,
    statement,
  );
}

export const STATEMENT_TIMEOUT_MESSAGE: string =
  "canceling statement due to statement timeout";

export function isStatementTimeoutFailure(failure: string): boolean {
  return failure.includes(STATEMENT_TIMEOUT_MESSAGE);
}
