export const OBPA_WINDOW_YEARS = 2;

export const OBPA_ARCHIVE_FLOOR_YEAR = 1970;

export const OBPA_FUTURE_YEARS = 1;

export interface ObpaDateWindow {

  readonly fromDate: string;

  readonly toDate: string;
}

export function buildObpaDateWindows(
  currentYear: number,
): readonly ObpaDateWindow[] {
  if (!Number.isInteger(currentYear)) {
    throw new Error(
      `buildObpaDateWindows: currentYear must be an integer, got ${String(currentYear)}`,
    );
  }
  if (currentYear < OBPA_ARCHIVE_FLOOR_YEAR) {
    throw new Error(
      `buildObpaDateWindows: currentYear ${String(currentYear)} precedes the archive floor ${String(OBPA_ARCHIVE_FLOOR_YEAR)}`,
    );
  }
  const lastYear = currentYear + OBPA_FUTURE_YEARS;
  const windows: ObpaDateWindow[] = [];
  for (
    let start = OBPA_ARCHIVE_FLOOR_YEAR;
    start <= lastYear;
    start += OBPA_WINDOW_YEARS
  ) {

    const end = Math.min(start + OBPA_WINDOW_YEARS - 1, lastYear);
    windows.push(
      Object.freeze({
        fromDate: `${String(start)}-01-01T00:00:00.000Z`,
        toDate: `${String(end)}-12-31T23:59:59.000Z`,
      }),
    );
  }
  windows.reverse();
  return Object.freeze(windows);
}
