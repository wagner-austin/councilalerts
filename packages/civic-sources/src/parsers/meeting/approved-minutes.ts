import { AttachmentKind } from "../meeting-types/attachment-kind.js";
import { MeetingType, meetingTypeNamed, meetingTypesNamed } from "./meeting-type.js";
import {
  approvalDating,
  MINUTES_APPROVAL_TITLE,
  minutesApprovalDeclarations,
  minutesDates,
  namesMinutes,
  namesOtherBody,
  PLAIN_MINUTES_KINDS,
  type MinutesApprovalFile,
  type MinutesApprovalItem,
  type MinutesApprovalSource,
} from "./minutes-by-date.js";
import { datesNamingSession, textAfterDate } from "./minutes-file-dates.js";

export interface ApprovingMeeting {

  readonly date: string;

  readonly items: readonly MinutesApprovalItem[];
}

export interface MeetingAwaitingMinutes {

  readonly id: number;

  readonly date: string;

  readonly meetingType: MeetingType;

  readonly soleSitting: boolean;
}

export interface ApprovedMinutesCandidate {

  readonly key: string;

  readonly namedByApproval: boolean;
}

interface CandidateFile {
  readonly file: MinutesApprovalFile;
  readonly approvalTitle: string;
  readonly isPlain: boolean;
  readonly namedByApproval: boolean;
}

const JOINT_COUNCIL: RegExp = /\bjoint\b[^]*\bcity\s+council\b|\bcity\s+council\b[^]*\bjoint\b/i;

const COMPATIBLE_SESSION: Readonly<Partial<Record<MeetingType, MeetingType>>> = Object.freeze({
  [MeetingType.StudySession]: MeetingType.Special,
  [MeetingType.Special]: MeetingType.StudySession,
  [MeetingType.Regular]: MeetingType.Adjourned,
  [MeetingType.Adjourned]: MeetingType.Regular,
});

function ownName(name: string, approvedOn: string): string {
  const after = textAfterDate(name, approvedOn);
  return after !== null && namesMinutes(after) ? after : name;
}

function isOtherBody(text: string, otherBodyNames: readonly string[]): boolean {
  return !JOINT_COUNCIL.test(text) && namesOtherBody(text, otherBodyNames);
}

function approvalNamesClosedSessionFor(approvalTitle: string, date: string): boolean {
  const byPhrase = datesNamingSession(approvalTitle, MeetingType.ClosedSession);
  if (byPhrase !== null) return byPhrase.includes(date);
  return meetingTypesNamed(approvalTitle).has(MeetingType.ClosedSession);
}

function appendCandidate(map: Map<string, CandidateFile[]>, key: string, candidate: CandidateFile): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [candidate]);
  else list.push(candidate);
}

function candidateRank(
  candidate: CandidateFile,
  meeting: MeetingAwaitingMinutes,
  allowTitleClosed: boolean,
): number | null {
  const named = meetingTypeNamed(candidate.file.name);
  let sessionRank: number | null = null;
  if (meeting.meetingType === MeetingType.ClosedSession) {
    if (named === MeetingType.ClosedSession) sessionRank = 0;
    else if (named === null && allowTitleClosed && approvalNamesClosedSessionFor(candidate.approvalTitle, meeting.date)) {
      sessionRank = 1;
    }
  } else if (named === meeting.meetingType) {
    sessionRank = 0;
  } else if (named !== null && named === COMPATIBLE_SESSION[meeting.meetingType]) {
    sessionRank = 1;
  } else if (named === null) {
    sessionRank = 2;
  } else if (meeting.soleSitting && named !== MeetingType.ClosedSession) {
    sessionRank = 3;
  }
  return sessionRank === null ? null : sessionRank * 2 + (candidate.isPlain ? 0 : 1);
}

function orderedCandidates(
  candidates: readonly CandidateFile[],
  meeting: MeetingAwaitingMinutes,
  allowTitleClosed: boolean,
): readonly ApprovedMinutesCandidate[] {
  const ranked: { readonly candidate: ApprovedMinutesCandidate; readonly rank: number }[] = [];
  for (const candidate of candidates) {
    const rank = candidateRank(candidate, meeting, allowTitleClosed);
    if (rank !== null) {
      ranked.push({
        candidate: Object.freeze({ key: candidate.file.url, namedByApproval: candidate.namedByApproval }),
        rank,
      });
    }
  }
  return ranked.sort((a, b) => a.rank - b.rank).map((entry) => entry.candidate);
}

export function approvedMinutesOf(
  approving: readonly ApprovingMeeting[],
  awaiting: readonly MeetingAwaitingMinutes[],
  meetingDates: ReadonlySet<string>,
  source: MinutesApprovalSource,
): ReadonlyMap<number, readonly ApprovedMinutesCandidate[]> {
  const declarations = minutesApprovalDeclarations(source);
  const singleByDate = new Map<string, CandidateFile[]>();
  const multiByDate = new Map<string, CandidateFile[]>();
  const undatedByDay = new Map<string, CandidateFile[]>();
  for (const meeting of [...approving].sort((a, b) => b.date.localeCompare(a.date))) {
    const earlier = new Set([...meetingDates].filter((date) => date < meeting.date));
    const recordCandidate = (candidate: CandidateFile, approvalTitle: string, allowUndated: boolean): void => {
      const matched = minutesDates(candidate.file, approvalTitle, earlier, meeting.date);
      const [firstDate, secondDate] = matched;
      if (firstDate !== undefined && secondDate === undefined) {
        appendCandidate(singleByDate, firstDate, candidate);
      } else if (secondDate !== undefined) {
        for (const date of matched) appendCandidate(multiByDate, date, candidate);
      } else if (allowUndated && candidate.file.holdsMinutes) {
        appendCandidate(undatedByDay, meeting.date, { ...candidate, namedByApproval: false });
      }
    };
    for (const item of meeting.items) {
      if (
        (!JOINT_COUNCIL.test(item.title) && isOtherBody(item.section ?? "", declarations.otherBodyNames)) ||
        isOtherBody(item.title, declarations.otherBodyNames)
      ) {
        continue;
      }
      const own = item.attachments.filter((a) => !isOtherBody(a.title, declarations.otherBodyNames));
      if (MINUTES_APPROVAL_TITLE.test(item.title)) {
        const approvalTitle = approvalDating(item);
        const offered: CandidateFile[] = [];
        for (const a of own) {
          const isPlain = PLAIN_MINUTES_KINDS.has(a.attachmentType);
          const isNamedReport = a.attachmentType === AttachmentKind.StaffReport && namesMinutes(a.title);
          if (!isPlain && !isNamedReport) continue;
          offered.push({
            file: { name: ownName(a.title, meeting.date), url: a.url, holdsMinutes: namesMinutes(a.title) },
            approvalTitle,
            isPlain,
            namedByApproval: true,
          });
        }
        const [only, second] = own;
        if (
          offered.length === 0 &&
          declarations.loneStaffReportHoldsMinutes &&
          only !== undefined &&
          second === undefined &&
          only.attachmentType === AttachmentKind.StaffReport
        ) {
          offered.push({
            file: { name: ownName(only.title, meeting.date), url: only.url, holdsMinutes: true },
            approvalTitle,
            isPlain: false,
            namedByApproval: true,
          });
        }
        for (const candidate of offered) recordCandidate(candidate, approvalTitle, true);
      } else {
        for (const a of own) {
          const isPlain = PLAIN_MINUTES_KINDS.has(a.attachmentType);
          if (!namesMinutes(a.title) || (!isPlain && a.attachmentType !== AttachmentKind.StaffReport)) continue;
          recordCandidate(
            {
              file: { name: ownName(a.title, meeting.date), url: a.url, holdsMinutes: true },
              approvalTitle: "",
              isPlain,
              namedByApproval: false,
            },
            "",
            false,
          );
        }
      }
    }
  }
  const byApprovingDay = [...undatedByDay].sort(([a], [b]) => a.localeCompare(b));
  const out = new Map<number, readonly ApprovedMinutesCandidate[]>();
  for (const meeting of awaiting) {
    if (meeting.meetingType === MeetingType.Cancelled) continue;
    const seen = new Map<string, ApprovedMinutesCandidate>();
    const addAll = (entries: readonly ApprovedMinutesCandidate[]): void => {
      for (const entry of entries) {
        if (!seen.has(entry.key)) seen.set(entry.key, entry);
      }
    };
    addAll(orderedCandidates(singleByDate.get(meeting.date) ?? [], meeting, true));
    addAll(orderedCandidates(multiByDate.get(meeting.date) ?? [], meeting, true));
    for (const [day, files] of byApprovingDay) {
      if (day > meeting.date) addAll(orderedCandidates(files, meeting, false));
    }
    if (seen.size > 0) out.set(meeting.id, Object.freeze([...seen.values()]));
  }
  return out;
}
