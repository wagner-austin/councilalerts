export type QueryFn = (
  sql: string,
  params?: readonly unknown[],
) => Promise<{ readonly rows: readonly Record<string, unknown>[] }>;

export const PG_LOCK_NOT_AVAILABLE = "55P03";

function assertPositiveIntegerMs(
  value: number,
  errorCode: string,
  settingName: string,
): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `${errorCode}: ${settingName} must be a positive integer of milliseconds, ` +
        `got ${String(value)}; zero would let a transaction wait forever.`,
    );
  }
}

export async function setTransactionLockTimeout(
  query: QueryFn,
  lockTimeoutMs: number,
  errorCode = "PG_LOCK_TIMEOUT_INVALID",
): Promise<void> {
  assertPositiveIntegerMs(lockTimeoutMs, errorCode, "the lock timeout");
  await query("SELECT set_config('lock_timeout', $1, TRUE)", [
    `${String(lockTimeoutMs)}ms`,
  ]);
}
