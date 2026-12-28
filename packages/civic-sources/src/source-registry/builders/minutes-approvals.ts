import type { MinutesApprovalSource } from "../../parsers/meeting/minutes-by-date.js";

export function minutesApprovalsSourceConfig(
  approvals: MinutesApprovalSource | undefined,
  loneReportField: string,
): Readonly<Record<string, unknown>> {
  if (approvals === undefined) return {};
  return {
    [loneReportField]: approvals.loneMinutesReport,
    ...(approvals.minutesOtherBodyNames.length === 0 ? {} : { minutesOtherBodyNames: approvals.minutesOtherBodyNames }),
  };
}
