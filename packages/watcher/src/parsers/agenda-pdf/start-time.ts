import type { AgendaPdfLine } from "./lines.js";
import { requireMatchGroup } from "@councilalerts/shared";

const CLOCK = /\b(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\b/i;

const MINUTES_PER_HOUR = 60;

const HALF_DAY_HOURS = 12;

export function clockMinutes(text: string): number | null {
  const match = CLOCK.exec(text);
  if (match === null) {
    return null;
  }
  const hour = Number(requireMatchGroup(match, 1)) % HALF_DAY_HOURS;
  const afternoon = requireMatchGroup(match, 3).toLowerCase() === "p" ? HALF_DAY_HOURS : 0;
  return (hour + afternoon) * MINUTES_PER_HOUR + Number(requireMatchGroup(match, 2));
}

export function opensAtClockTime(text: string): boolean {
  const match = CLOCK.exec(text);
  return match !== null && match.index === 0;
}

export function printedStartMinutes(lines: readonly AgendaPdfLine[]): number | null {
  for (const line of lines) {
    const minutes = clockMinutes(line.text);
    if (minutes !== null) {
      return minutes;
    }
  }
  return null;
}
