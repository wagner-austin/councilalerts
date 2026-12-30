import { z } from "zod";

const ISO_DATE_PATTERN: RegExp = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const ISO_DATE_LENGTH = 10;
const SHORT_MONTH_LENGTH = 3;

const isoDateString = z.string().regex(ISO_DATE_PATTERN);

export const MONTH_NAMES: readonly string[] = Object.freeze([
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]);

export function requireMonthNumber(name: string): number {
  const wanted = name.toLowerCase();
  const index = MONTH_NAMES.map((month) => month.toLowerCase()).findIndex(
    (month) => month === wanted || month.slice(0, SHORT_MONTH_LENGTH) === wanted,
  );
  if (index < 0) {
    throw new Error(`Unknown month name: ${name}`);
  }
  return index + 1;
}

export function fullYear(printed: string): number {
  return printed.length === 2 ? 2000 + Number(printed) : Number(printed);
}

export function joinIsoDate(
  year: number | string,
  month: number | string,
  day: number | string,
): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function requireNullableCalendarDate(
  value: unknown,
  field: string,
): string | null {
  if (value === null) {
    return null;
  }
  const parsedStr = isoDateString.safeParse(value);
  if (!parsedStr.success) {
    throw new Error(`${field} must be a YYYY-MM-DD ISO date, got ${JSON.stringify(value)}`);
  }
  const raw = parsedStr.data;
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`${field} is not a real calendar date: "${raw}"`);
  }
  const normalized = parsed.toISOString().slice(0, ISO_DATE_LENGTH);
  if (normalized !== raw) {
    throw new Error(
      `${field} is not a real calendar date: "${raw}" rolls over to "${normalized}"`,
    );
  }
  return raw;
}
