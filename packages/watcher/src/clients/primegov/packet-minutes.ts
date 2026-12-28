import type {
  ParsedAgendaItem,
  MinutesApproval,
  MinutesApprovalSource,
} from "@councilalerts/civic-sources";
import {
  MeetingType,
  meetingTypeNamed,
  minutesApprovalDeclarations,
  minutesApprovalsOfParsedItems,
  namesOtherBody,
  plainMinutesFiles,
  extractIsoDates,
} from "@councilalerts/civic-sources";

function offeredSessions(approval: MinutesApproval): readonly (MeetingType | null)[] {
  return approval.files.filter((file) => file.holdsMinutes).map((file) => meetingTypeNamed(file.name));
}

function offersNoOpenSessionMinutes(approval: MinutesApproval): boolean {
  return offeredSessions(approval).every((session) => session === MeetingType.ClosedSession);
}

export function offersNoPrimeGovOpenSessionMinutes(items: readonly ParsedAgendaItem[], config: MinutesApprovalSource): boolean {
  return minutesApprovalsOfParsedItems(items, minutesApprovalDeclarations(config)).some(offersNoOpenSessionMinutes);
}

export function addPrimeGovPacketMinutes(
  listed: readonly ParsedAgendaItem[],
  printedItems: readonly ParsedAgendaItem[],
  config: MinutesApprovalSource,
): readonly ParsedAgendaItem[] {
  const declarations = minutesApprovalDeclarations(config);
  const spans = printedItems
    .flatMap((item) => item.attachments)
    .filter(
      (attachment) =>
        attachment.pages !== null &&
        !namesOtherBody(attachment.title, declarations.otherBodyNames) &&
        plainMinutesFiles([{ name: attachment.title, url: attachment.url, kind: attachment.attachmentType }]).some((file) => file.holdsMinutes),
    );
  return Object.freeze(
    listed.map((item) => {
      const [approval] = minutesApprovalsOfParsedItems([item], declarations);
      if (approval === undefined || !offersNoOpenSessionMinutes(approval)) {
        return item;
      }
      const days = extractIsoDates(approval.title);
      const offered = offeredSessions(approval);
      const minutes = spans.filter(
        (span) => extractIsoDates(span.title).some((day) => days.includes(day)) && !offered.includes(meetingTypeNamed(span.title)),
      );
      return minutes.length === 0 ? item : Object.freeze({ ...item, attachments: Object.freeze([...item.attachments, ...minutes]) });
    }),
  );
}
