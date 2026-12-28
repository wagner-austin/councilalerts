import { isMember } from "@councilalerts/shared";

export enum MeetingType {
  Cancelled = "cancelled",
  Continuance = "continuance",
  ClosedSession = "closed-session",
  StudySession = "study-session",
  Adjourned = "adjourned",
  Special = "special",
  Regular = "regular",
}

const TYPE_PATTERNS: readonly (readonly [
  Exclude<MeetingType, MeetingType.Regular>,
  RegExp,
])[] = [

  [MeetingType.Cancelled, /(?<![a-z])cancel|[-–]\s*dark\s*$/i],
  [MeetingType.Continuance, /(?<![a-z])continu(?:ance|ed)(?![a-z])/i],

  [MeetingType.ClosedSession, /(?<!(?<![a-z])no\s)(?<![a-z])(?:closed|executive)[ _]sess+ion(?![a-z])/i],
  [MeetingType.StudySession, /(?<![a-z])(?:study[ _]sess+ion|workshop)(?![a-z])/i],

  [MeetingType.Adjourned, /(?<![a-z])adjourn(?:ed|ment)(?![a-z])/i],

  [MeetingType.Special, /(?<![a-z])(?:special(?:mtg)?|emergency[ _]meeting|\d{1,4}\s?[ap]m\s+emergency)(?![a-z])/i],
];

export const REGULAR_PATTERN: RegExp = /(?<![a-z])(?:regular|regmtg)(?![a-z])/i;

const MEETING_TYPE_WORDS: readonly (readonly [MeetingType, RegExp])[] = [
  ...TYPE_PATTERNS,
  [MeetingType.Regular, REGULAR_PATTERN],
];

const SITTING_SEPARATOR: RegExp = /(?<!\bw)\/|,(?!\s*\d{4}\b)|[;&]|\band\b/i;

const WHOLE_MEETING_TYPES: ReadonlySet<MeetingType> = new Set([
  MeetingType.Cancelled,
  MeetingType.Continuance,
]);

export function scanForType(text: string, bodyName: string | undefined): MeetingType | null {
  const type = firstTypeNamed(text);
  if (type === null || WHOLE_MEETING_TYPES.has(type)) {
    return type;
  }
  const sittings = text.split(SITTING_SEPARATOR);
  const guest = guestSitting(sittings, bodyName);

  const guestType = guest === undefined ? null : meetingTypeNamed(guest);
  if (guestType !== null) {
    return guestType;
  }
  const listsARegularSitting = sittings.some(
    (sitting) => REGULAR_PATTERN.test(sitting) && firstTypeNamed(sitting) === null,
  );
  return listsARegularSitting ? MeetingType.Regular : type;
}

function guestSitting(sittings: readonly string[], bodyName: string | undefined): string | undefined {
  if (bodyName === undefined || bodyName.length === 0) {
    return undefined;
  }
  const body = bodyName.toLowerCase();
  const [host, ...rest] = sittings.map((sitting) => sitting.toLowerCase());
  if (host === undefined || host.includes(body)) {
    return undefined;
  }
  const index = rest.findIndex((sitting) => sitting.includes(body));
  return index === -1 ? undefined : sittings[index + 1];
}

function firstTypeNamed(text: string): MeetingType | null {
  for (const [type, pattern] of TYPE_PATTERNS) {
    if (pattern.test(text)) {
      return type;
    }
  }
  return null;
}

export function meetingTypeNamed(text: string): MeetingType | null {
  return scanForType(text, undefined) ?? (REGULAR_PATTERN.test(text) ? MeetingType.Regular : null);
}

export function meetingTypesNamed(text: string): ReadonlySet<MeetingType> {
  return new Set<MeetingType>(MEETING_TYPE_WORDS.filter(([, pattern]) => pattern.test(text)).map(([type]) => type));
}

export function recordingSitting(title: string): MeetingType {
  return meetingTypesNamed(title).has(MeetingType.Special) ? MeetingType.Special : MeetingType.Regular;
}

export function requireMeetingType(
  value: unknown,
  field: string,
): MeetingType {
  if (isMember(value, MeetingType)) {
    return value;
  }
  throw new Error(
    `${field} must be one of ${Object.values(MeetingType).join("/")}, got ` +
      `${JSON.stringify(value)}. Parsers resolve this through ` +
      "normalizeMeetingType; a raw platform string is never valid here.",
  );
}
