import type {
  ParsedAgendaItem,
  MinutesApprovalFile,
  MinutesApprovalSource,
} from "@councilalerts/civic-sources";
import {
  buildMinutesFilesByDate,
  minutesApprovalDeclarations,
  minutesApprovalsOfParsedItems,
} from "@councilalerts/civic-sources";

export function buildPrimeGovMinutesByDate(
  items: readonly ParsedAgendaItem[],
  meetingDates: ReadonlySet<string>,
  config: MinutesApprovalSource,
): ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]> {

  return buildMinutesFilesByDate(minutesApprovalsOfParsedItems(items, minutesApprovalDeclarations(config)), meetingDates, null);
}
