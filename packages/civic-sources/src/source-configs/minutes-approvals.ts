import { requireMember } from "@councilalerts/shared";
import { z } from "zod";
import { LoneMinutesReport, type MinutesApprovalSource } from "../parsers/meeting/minutes-by-date.js";
import {
  NON_EMPTY_STRING_ARRAY,
  assertMinutesOtherBodyNamesDeclared,
  parseStrictSourceConfig,
} from "./_primitives.js";

const LONE_REPORT_FIELDS: readonly string[] = Object.freeze([
  "granicusLoneMinutesReport",
  "primegovLoneMinutesReport",
  "minutesApprovalLoneReport",
]);

const MinutesApprovalsFragmentSchema = z.object({
  granicusLoneMinutesReport: z.string().optional(),
  primegovLoneMinutesReport: z.string().optional(),
  minutesApprovalLoneReport: z.string().optional(),
  minutesOtherBodyNames: NON_EMPTY_STRING_ARRAY.optional(),
});

export function decodeMinutesApprovalSource(
  sourceConfig: Readonly<Record<string, unknown>>,
  loneReportField: "granicusLoneMinutesReport" | "primegovLoneMinutesReport" | "minutesApprovalLoneReport",
): MinutesApprovalSource | null {
  const fragment = parseStrictSourceConfig(MinutesApprovalsFragmentSchema, sourceConfig);
  const declared = fragment[loneReportField];
  if (declared === undefined) {
    assertMinutesOtherBodyNamesDeclared(
      fragment.minutesOtherBodyNames,
      LONE_REPORT_FIELDS.some((field) => field in sourceConfig),
    );
    return null;
  }
  return Object.freeze({
    minutesOtherBodyNames:
      fragment.minutesOtherBodyNames === undefined
        ? Object.freeze([])
        : Object.freeze([...fragment.minutesOtherBodyNames]),
    loneMinutesReport: requireMember(
      declared,
      `sourceConfig.${loneReportField}`,
      LoneMinutesReport,
    ),
  });
}
