import {
  PlatformKeyType,
  requireMember,
  requireNullableCalendarDate,
  tryCompileRegex,
} from "@councilalerts/shared";
import { z } from "zod";
import { LoneMinutesReport } from "../parsers/meeting/minutes-by-date.js";

export type RequireExplicitKeys<T> = { readonly [K in keyof T]-?: T[K] };

export const NON_EMPTY_STRING_ARRAY = z
  .array(z.string(), { error: "must be an array of strings" })
  .min(1, { error: "must not be empty" })
  .readonly();

export const POSITIVE_INT_ARRAY = z
  .array(
    z.number({ error: "must be a positive integer" }).int({ error: "must be a positive integer" }).positive({ error: "must be a positive integer" }),
    { error: "must be an array of positive integers" },
  )
  .min(1, { error: "must not be empty" })
  .readonly();

export const MINUTES_APPROVAL_WIRE_FIELDS = {
  minutesApprovalLoneReport: z.string().optional(),
  minutesOtherBodyNames: NON_EMPTY_STRING_ARRAY.optional(),
} as const;

function formatZodIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path.length > 0 ? `sourceConfig.${issue.path.map(String).join(".")}` : "sourceConfig";
  return `${path}: ${issue.message}`;
}

export function parseStrictSourceConfig<T>(
  schema: z.ZodType<T>,
  sourceConfig: Readonly<Record<string, unknown>>,
): T {
  const parsed = schema.safeParse(sourceConfig);
  if (parsed.success) {
    return parsed.data;
  }
  const issues = parsed.error.issues.map(formatZodIssue).join("; ");
  throw new Error(issues);
}

export function decodeLastMeetingDateValue(
  raw: string | null | undefined,
  field: string,
): string | null {
  if (raw === undefined) return null;
  return requireNullableCalendarDate(raw, `sourceConfig.${field}`);
}

export function decodeDeferToValue(
  raw: string | undefined,
  field: string,
): PlatformKeyType | null {
  if (raw === undefined) return null;
  return requireMember(raw, `sourceConfig.${field}`, PlatformKeyType);
}

export function decodeOptionalTitlePatternValue(
  raw: string | undefined,
): string | undefined {
  if (raw === undefined || raw.length === 0) return undefined;
  const compiled = tryCompileRegex(raw, "sourceConfig.titlePattern");
  if (!compiled.ok) {
    throw new Error(compiled.error);
  }
  return raw;
}

export function assertMinutesOtherBodyNamesDeclared(
  minutesOtherBodyNames: readonly string[] | undefined,
  hasLoneReport: boolean,
): void {
  if (minutesOtherBodyNames !== undefined && !hasLoneReport) {
    throw new Error(
      "MINUTES_APPROVALS_UNDECLARED: sourceConfig.minutesOtherBodyNames is declared without granicusLoneMinutesReport or primegovLoneMinutesReport or minutesApprovalLoneReport, one of which turns a minutes-approval join on",
    );
  }
}

export function validateMinutesApprovalWireFields(
  wire: {
    readonly minutesApprovalLoneReport?: string | undefined;
    readonly minutesOtherBodyNames?: readonly string[] | undefined;
  },
  extraLoneReportPresent = false,
): void {
  if (wire.minutesApprovalLoneReport !== undefined) {
    requireMember(wire.minutesApprovalLoneReport, "sourceConfig.minutesApprovalLoneReport", LoneMinutesReport);
  }
  assertMinutesOtherBodyNamesDeclared(
    wire.minutesOtherBodyNames,
    wire.minutesApprovalLoneReport !== undefined || extraLoneReportPresent,
  );
}
