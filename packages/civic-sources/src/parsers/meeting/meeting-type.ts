import {
  MeetingType,
  REGULAR_PATTERN,
  meetingTypeNamed,
  meetingTypesNamed,
  recordingSitting,
  requireMeetingType,
  scanForType,
} from "./meeting-type-vocab.js";

export {
  MeetingType,
  meetingTypeNamed,
  meetingTypesNamed,
  recordingSitting,
  requireMeetingType,
};

export interface PrintedMeetingEvidence {

  readonly notice: MeetingType | null;

  readonly sitting: MeetingType | null;
}

export interface MeetingTypeEvidence {

  readonly name: string;

  readonly declared: string | null;

  readonly cancelled: boolean;

  readonly printedNotice: PrintedMeetingEvidence | null;

  readonly comment: string | null;

  readonly fileSuffix: string | null;

  readonly bodyLabel: string | null;

  readonly bodyName: string | null;
}

export interface MeetingTypePrecedenceStep {
  readonly source: string;
  readonly resolve: (evidence: MeetingTypeEvidence) => MeetingType | null;
}

function stripBodyLabel(
  text: string,
  bodyLabel: string | null,
): string {
  if (bodyLabel === null || bodyLabel.length === 0) {
    return text;
  }
  const lower = text.toLowerCase();
  const label = bodyLabel.toLowerCase();
  if (!lower.startsWith(label)) {
    return text;
  }
  return text.slice(bodyLabel.length).trim();
}

const COMMENT_SPECIAL_CLOSED_SESSION = /\bspecial\s+closed\s+session\b/i;

const COMMENT_SPECIAL_MEETING = /\b(?:special|emergency)\s+meeting\b/i;

const COMMENT_CALLED_LINE = /^(?:(?:special|emergency)\b(?!\s+meetings\s+of\b).*\b(?:mee\w*|session)\b|.*\bworkshop\b)/i;

const COMMENT_ADJOURNED_MEETING = /\badjourned\s+regular\s+meeting\b/i;

const COMMENT_STANDALONE_SITTING = /^(?:closed|executive|study)\s+sess+ion$/i;

function explicitTypeInText(text: string, bodyName: string | null): MeetingType | null {
  const qualified = scanForType(text, bodyName ?? undefined);
  if (qualified !== null) {
    return qualified;
  }
  return REGULAR_PATTERN.test(text) ? MeetingType.Regular : null;
}

function resolveCommentType(comment: string | null): MeetingType | null {
  if (comment === null) {
    return null;
  }
  const trimmed = comment.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (COMMENT_SPECIAL_CLOSED_SESSION.test(trimmed)) {
    return MeetingType.ClosedSession;
  }
  if (COMMENT_SPECIAL_MEETING.test(trimmed)) {
    return MeetingType.Special;
  }
  const called = trimmed.split(/\r?\n/).find((line) => COMMENT_CALLED_LINE.test(line.trim()));
  if (called !== undefined) {
    return meetingTypeNamed(called);
  }
  if (COMMENT_ADJOURNED_MEETING.test(trimmed)) {
    return MeetingType.Adjourned;
  }
  if (REGULAR_PATTERN.test(trimmed)) {
    return MeetingType.Regular;
  }
  if (COMMENT_STANDALONE_SITTING.test(trimmed)) {
    return meetingTypeNamed(trimmed);
  }
  return null;
}

function resolveFileSuffix(fileSuffix: string | null): MeetingType | null {
  if (fileSuffix === null) {
    return null;
  }
  const trimmed = fileSuffix.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/^sp$/i.test(trimmed)) {
    return MeetingType.Special;
  }
  return meetingTypeNamed(trimmed);
}

export const MEETING_TYPE_PRECEDENCE: readonly MeetingTypePrecedenceStep[] = Object.freeze([
  Object.freeze({
    source: "cancelled",
    resolve: (e: MeetingTypeEvidence): MeetingType | null => (e.cancelled ? MeetingType.Cancelled : null),
  }),
  Object.freeze({
    source: "printedNotice.notice",
    resolve: (e: MeetingTypeEvidence): MeetingType | null => e.printedNotice?.notice ?? null,
  }),
  Object.freeze({
    source: "declared",
    resolve: (e: MeetingTypeEvidence): MeetingType | null =>
      e.declared !== null && e.declared.length > 0
        ? explicitTypeInText(stripBodyLabel(e.declared, e.bodyLabel), e.bodyName)
        : null,
  }),
  Object.freeze({
    source: "name",
    resolve: (e: MeetingTypeEvidence): MeetingType | null =>
      explicitTypeInText(stripBodyLabel(e.name, e.bodyLabel), e.bodyName),
  }),
  Object.freeze({
    source: "comment",
    resolve: (e: MeetingTypeEvidence): MeetingType | null => resolveCommentType(e.comment),
  }),
  Object.freeze({
    source: "printedNotice.sitting",
    resolve: (e: MeetingTypeEvidence): MeetingType | null => e.printedNotice?.sitting ?? null,
  }),
  Object.freeze({
    source: "fileSuffix",
    resolve: (e: MeetingTypeEvidence): MeetingType | null => resolveFileSuffix(e.fileSuffix),
  }),
]);

export function normalizeMeetingType(
  evidence: MeetingTypeEvidence,
): MeetingType {
  for (const step of MEETING_TYPE_PRECEDENCE) {
    const resolved = step.resolve(evidence);
    if (resolved !== null) {
      return resolved;
    }
  }
  return MeetingType.Regular;
}
