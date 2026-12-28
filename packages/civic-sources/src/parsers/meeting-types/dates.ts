import {
  requireMatchGroup,
  requireString,
  ValidationError,
} from "@councilalerts/shared";

const WALL_CLOCK_TIME_PATTERN: RegExp = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function requireWallClockTime(value: unknown, field: string): string {
  const s = requireString(value, field);
  if (!WALL_CLOCK_TIME_PATTERN.test(s)) {
    throw new Error(`${field} must be a 24-hour HH:MM time, got "${s}"`);
  }
  return s;
}

export function requireNullableWallClockTime(
  value: unknown,
  field: string,
): string | null {
  if (value === null) return null;
  return requireWallClockTime(value, field);
}

export function requireNullableNonBlankText(
  value: unknown,
  field: string,
): string | null {
  if (value === null) return null;
  const s = requireString(value, field);
  if (s.trim().length === 0) {
    throw new Error(`${field} must be null or non-blank text, got ${JSON.stringify(s)}`);
  }
  return s;
}

export function normalizeMeetingLocation(raw: string | null): string | null {
  if (raw === null) return null;
  const trimmed = raw.replace(/\r\n?/g, "\n").trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function parseWallClockTime(
  raw: string | null,
  field: string,
): string | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const twelveHour = /^(\d{1,2}):(\d{2})\s*([ap])\.?m\.?$/i.exec(trimmed);
  if (twelveHour !== null) {
    const hour12 = Number.parseInt(requireMatchGroup(twelveHour, 1), 10);
    const minute = Number.parseInt(requireMatchGroup(twelveHour, 2), 10);
    const meridiem = requireMatchGroup(twelveHour, 3).toUpperCase();
    if (hour12 < 1 || hour12 > 12 || minute > 59) {
      throw new ValidationError(
        field,
        `unrecognized wall-clock time ${JSON.stringify(raw)}`,
      );
    }
    const hour24 = meridiem === "A"
      ? (hour12 === 12 ? 0 : hour12)
      : (hour12 === 12 ? 12 : hour12 + 12);
    return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  const twentyFourHour = /^(\d{1,2}):(\d{2})(?::[0-5]\d)?$/.exec(trimmed);
  if (twentyFourHour !== null) {
    const hour24 = Number.parseInt(requireMatchGroup(twentyFourHour, 1), 10);
    const minute = Number.parseInt(requireMatchGroup(twentyFourHour, 2), 10);
    if (hour24 > 23 || minute > 59) {
      throw new ValidationError(
        field,
        `unrecognized wall-clock time ${JSON.stringify(raw)}`,
      );
    }
    return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  throw new ValidationError(
    field,
    `unrecognized wall-clock time ${JSON.stringify(raw)}`,
  );
}
