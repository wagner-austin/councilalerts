import { requireMember } from "@councilalerts/shared";
import { z } from "zod";
import { LoneMinutesReport, type MinutesApprovalSource } from "../parsers/meeting/minutes-by-date.js";
import {
  MINUTES_APPROVAL_WIRE_FIELDS,
  POSITIVE_INT_ARRAY,
  parseStrictSourceConfig,
  validateMinutesApprovalWireFields,
  type RequireExplicitKeys,
} from "./_primitives.js";
import {
  AGENDA_CENTER_HOST_WIRE_FIELDS,
  decodeAgendaCenterAgendaHost,
  type AgendaCenterAgendaHost,
} from "./agenda-host.js";

export const LegistarSourceConfigSchema = z
  .object({
    legistarClient: z.string(),
    legistarBodyIds: POSITIVE_INT_ARRAY,
    jurisdiction: z.string(),
    bodySlug: z.string(),
    minutesMatterTitlePattern: z.string().optional(),
    ...AGENDA_CENTER_HOST_WIRE_FIELDS,
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type LegistarSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof LegistarSourceConfigSchema>,
    | "minutesMatterTitlePattern"
    | keyof typeof AGENDA_CENTER_HOST_WIRE_FIELDS
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly minutesMatterTitlePattern: RegExp | null;
  readonly agendaHost: AgendaCenterAgendaHost | null;
};

export function parseLegistarSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): LegistarSourceConfig {
  const wire = parseStrictSourceConfig(LegistarSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    legistarClient: wire.legistarClient,
    legistarBodyIds: Object.freeze([...wire.legistarBodyIds]),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    minutesMatterTitlePattern:
      wire.minutesMatterTitlePattern !== undefined
        ? new RegExp(wire.minutesMatterTitlePattern, "i")
        : null,
    agendaHost: decodeAgendaCenterAgendaHost(sourceConfig, "Legistar"),
  };
}

export const CivicClerkSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    civicclerkTenant: z.string(),
    civicclerkCategoryId: z.number().finite(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...AGENDA_CENTER_HOST_WIRE_FIELDS,
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type CivicClerkSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof CivicClerkSourceConfigSchema>,
    keyof typeof AGENDA_CENTER_HOST_WIRE_FIELDS | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly agendaHost: AgendaCenterAgendaHost | null;
};

export function parseCivicClerkSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): CivicClerkSourceConfig {
  const wire = parseStrictSourceConfig(CivicClerkSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    baseUrl: wire.baseUrl,
    civicclerkTenant: wire.civicclerkTenant,
    civicclerkCategoryId: wire.civicclerkCategoryId,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    agendaHost: decodeAgendaCenterAgendaHost(sourceConfig, "CivicClerk"),
  };
}

export const PrimeGovSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    primegovCommitteeId: z.number().finite(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    primegovLoneMinutesReport: z.string().optional(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type PrimeGovSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof PrimeGovSourceConfigSchema>,
    "primegovLoneMinutesReport" | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly minutesApprovals: MinutesApprovalSource | null;
};

export function parsePrimeGovSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): PrimeGovSourceConfig {
  const wire = parseStrictSourceConfig(PrimeGovSourceConfigSchema, sourceConfig);
  const hasMinutesDeclaration =
    wire.primegovLoneMinutesReport !== undefined || wire.minutesOtherBodyNames !== undefined;
  let minutesApprovals: MinutesApprovalSource | null = null;
  if (hasMinutesDeclaration) {
    if (wire.primegovLoneMinutesReport === undefined) {
      throw new Error(
        "sourceConfig.primegovLoneMinutesReport must be a string, got undefined",
      );
    }
    minutesApprovals = Object.freeze({
      minutesOtherBodyNames:
        wire.minutesOtherBodyNames === undefined
          ? Object.freeze([])
          : Object.freeze([...wire.minutesOtherBodyNames]),
      loneMinutesReport: requireMember(
        wire.primegovLoneMinutesReport,
        "sourceConfig.primegovLoneMinutesReport",
        LoneMinutesReport,
      ),
    });
  }
  validateMinutesApprovalWireFields(wire, wire.primegovLoneMinutesReport !== undefined);
  return {
    baseUrl: wire.baseUrl,
    primegovCommitteeId: wire.primegovCommitteeId,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    minutesApprovals,
  };
}
