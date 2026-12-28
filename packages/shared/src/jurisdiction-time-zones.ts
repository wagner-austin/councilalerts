import { trySync } from "./validation/decode-result.js";

export interface JurisdictionTimeZone {
  readonly jurisdiction: string;
  readonly timeZone: string;
}

export const JURISDICTION_TIME_ZONES: readonly JurisdictionTimeZone[] = [
  { jurisdiction: "aliso-viejo", timeZone: "America/Los_Angeles" },
  { jurisdiction: "anaheim", timeZone: "America/Los_Angeles" },
  { jurisdiction: "brea", timeZone: "America/Los_Angeles" },
  { jurisdiction: "buena-park", timeZone: "America/Los_Angeles" },
  { jurisdiction: "city-of-orange", timeZone: "America/Los_Angeles" },
  { jurisdiction: "costa-mesa", timeZone: "America/Los_Angeles" },
  { jurisdiction: "cypress", timeZone: "America/Los_Angeles" },
  { jurisdiction: "dana-point", timeZone: "America/Los_Angeles" },
  { jurisdiction: "fountain-valley", timeZone: "America/Los_Angeles" },
  { jurisdiction: "fullerton", timeZone: "America/Los_Angeles" },
  { jurisdiction: "gardengrove", timeZone: "America/Los_Angeles" },
  { jurisdiction: "huntington-beach", timeZone: "America/Los_Angeles" },
  { jurisdiction: "irvine", timeZone: "America/Los_Angeles" },
  { jurisdiction: "la-habra", timeZone: "America/Los_Angeles" },
  { jurisdiction: "la-palma", timeZone: "America/Los_Angeles" },
  { jurisdiction: "laguna-beach", timeZone: "America/Los_Angeles" },
  { jurisdiction: "laguna-hills", timeZone: "America/Los_Angeles" },
  { jurisdiction: "laguna-niguel", timeZone: "America/Los_Angeles" },
  { jurisdiction: "laguna-woods", timeZone: "America/Los_Angeles" },
  { jurisdiction: "lake-forest", timeZone: "America/Los_Angeles" },
  { jurisdiction: "los-alamitos", timeZone: "America/Los_Angeles" },
  { jurisdiction: "mission-viejo", timeZone: "America/Los_Angeles" },
  { jurisdiction: "newport-beach", timeZone: "America/Los_Angeles" },
  { jurisdiction: "placentia", timeZone: "America/Los_Angeles" },
  { jurisdiction: "rancho-santa-margarita", timeZone: "America/Los_Angeles" },
  { jurisdiction: "san-clemente", timeZone: "America/Los_Angeles" },
  { jurisdiction: "san-juan-capistrano", timeZone: "America/Los_Angeles" },
  { jurisdiction: "santa-ana", timeZone: "America/Los_Angeles" },
  { jurisdiction: "seal-beach", timeZone: "America/Los_Angeles" },
  { jurisdiction: "stanton", timeZone: "America/Los_Angeles" },
  { jurisdiction: "tustin", timeZone: "America/Los_Angeles" },
  { jurisdiction: "villa-park", timeZone: "America/Los_Angeles" },
  { jurisdiction: "westminster", timeZone: "America/Los_Angeles" },
  { jurisdiction: "yorba-linda", timeZone: "America/Los_Angeles" },
];

export function isValidIanaTimeZone(timeZone: string): boolean {
  if (timeZone.trim() !== timeZone || timeZone.length === 0) return false;
  return trySync(() => new Intl.DateTimeFormat("en-US", { timeZone })).ok;
}

export class MissingJurisdictionTimeZoneError extends Error {
  readonly code = "JURISDICTION_TIMEZONE_MISSING";
  readonly jurisdiction: string;

  constructor(jurisdiction: string) {
    super(
      `Jurisdiction "${jurisdiction}" has no valid timeZone in the jurisdiction registry`,
    );
    this.name = "MissingJurisdictionTimeZoneError";
    this.jurisdiction = jurisdiction;
  }
}

export function requireJurisdictionTimeZone(
  jurisdiction: string,
  entries: readonly JurisdictionTimeZone[] = JURISDICTION_TIME_ZONES,
): string {
  const entry = entries.find(
    (candidate) => candidate.jurisdiction === jurisdiction,
  );
  if (entry === undefined || !isValidIanaTimeZone(entry.timeZone)) {
    throw new MissingJurisdictionTimeZoneError(jurisdiction);
  }
  return entry.timeZone;
}
