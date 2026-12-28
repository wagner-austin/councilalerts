export function decodeLastRanAt(raw: unknown): Date | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  if (raw instanceof Date) {
    return raw;
  }
  throw new Error(
    `decodeLastRanAt: expected Date or null, got ${typeof raw}`,
  );
}

export function isFreshnessStale(
  thresholdHours: number,
  lastSuccessAt: Date | undefined,
  now: Date,
): boolean {
  if (lastSuccessAt === undefined) {
    return true;
  }
  const intervalMs = thresholdHours * 60 * 60 * 1000;
  return now.getTime() - lastSuccessAt.getTime() >= intervalMs;
}
