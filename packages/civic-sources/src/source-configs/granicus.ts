import type { PlatformKeyType } from "@councilalerts/shared";
import { z } from "zod";
import type { MinutesApprovalSource } from "../parsers/meeting/minutes-by-date.js";
import { GranicusAgendaHost } from "../source-registry/types/granicus-agenda-host.js";
import type { GranicusLegistarRecordings } from "../source-registry/types/granicus-legistar-recordings.js";
import {
  MINUTES_APPROVAL_WIRE_FIELDS,
  NON_EMPTY_STRING_ARRAY,
  POSITIVE_INT_ARRAY,
  decodeDeferToValue,
  decodeLastMeetingDateValue,
  decodeOptionalTitlePatternValue,
  parseStrictSourceConfig,
  validateMinutesApprovalWireFields,
  type RequireExplicitKeys,
} from "./_primitives.js";
import { decodeMinutesApprovalSource } from "./minutes-approvals.js";
import {
  LASERFICHE_MINUTES_HOST_WIRE_FIELDS,
  decodeMinutesHost,
  type LaserficheMinutesHost,
} from "./minutes-host.js";

export const GranicusStructuralSourceConfigSchema = z
  .object({
    granicusSubdomain: z.string(),
    viewId: z.number().finite(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    titlePattern: z.string().optional(),
    agendaHost: z.string().optional(),
    ...LASERFICHE_MINUTES_HOST_WIRE_FIELDS,
    granicusLoneMinutesReport: z.string().optional(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
    granicusLastMeetingDate: z.string().nullable().optional(),
    granicusItemsDeferTo: z.string().optional(),
    legistarClient: z.string().optional(),
    legistarBodyIds: POSITIVE_INT_ARRAY.optional(),
  })
  .strict()
  .readonly();

export type GranicusStructuralSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof GranicusStructuralSourceConfigSchema>,
    | "agendaHost"
    | keyof typeof LASERFICHE_MINUTES_HOST_WIRE_FIELDS
    | "granicusLoneMinutesReport"
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
    | "granicusLastMeetingDate"
    | "granicusItemsDeferTo"
    | "legistarClient"
    | "legistarBodyIds"
  >
> & {
  readonly agendaHost: GranicusAgendaHost;
  readonly minutesHost: LaserficheMinutesHost | null;
  readonly minutesApprovals: MinutesApprovalSource | null;
  readonly lastMeetingDate: string | null;
  readonly itemsDeferTo: PlatformKeyType | null;
  readonly legistarRecordings: GranicusLegistarRecordings | null;
};

function decodeGranicusAgendaHost(declared: string | undefined): GranicusAgendaHost {
  if (declared === undefined) return GranicusAgendaHost.Granicus;
  if (declared === GranicusAgendaHost.Granicus) return GranicusAgendaHost.Granicus;
  if (declared === GranicusAgendaHost.Questys) return GranicusAgendaHost.Questys;
  if (declared === GranicusAgendaHost.OnBase) return GranicusAgendaHost.OnBase;
  throw new Error(
    `GRANICUS_AGENDA_HOST_UNKNOWN: sourceConfig.agendaHost is "${declared}"; the hosts are "granicus", "questys" and "onbase"`,
  );
}

function decodeLegistarRecordings(
  legistarClient: string | undefined,
  legistarBodyIds: readonly number[] | undefined,
): GranicusLegistarRecordings | null {
  if (legistarClient === undefined && legistarBodyIds === undefined) return null;
  if (legistarClient === undefined) {
    throw new Error("sourceConfig.legistarClient: required when legistarBodyIds is declared");
  }
  if (legistarBodyIds === undefined) {
    throw new Error("sourceConfig.legistarBodyIds: required when legistarClient is declared");
  }
  return {
    legistarClient,
    legistarBodyIds: Object.freeze([...legistarBodyIds]),
  };
}

export function parseGranicusStructuralSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): GranicusStructuralSourceConfig {
  const wire = parseStrictSourceConfig(GranicusStructuralSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire, wire.granicusLoneMinutesReport !== undefined);
  return {
    granicusSubdomain: wire.granicusSubdomain,
    viewId: wire.viewId,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    titlePattern: decodeOptionalTitlePatternValue(wire.titlePattern),
    agendaHost: decodeGranicusAgendaHost(wire.agendaHost),
    minutesHost: decodeMinutesHost(sourceConfig),
    minutesApprovals: decodeMinutesApprovalSource(sourceConfig, "granicusLoneMinutesReport"),
    lastMeetingDate: decodeLastMeetingDateValue(wire.granicusLastMeetingDate, "granicusLastMeetingDate"),
    itemsDeferTo: decodeDeferToValue(wire.granicusItemsDeferTo, "granicusItemsDeferTo"),
    legistarRecordings: decodeLegistarRecordings(wire.legistarClient, wire.legistarBodyIds),
  };
}

export const GovAccessArchiveSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    govAccessYearPagePaths: NON_EMPTY_STRING_ARRAY,
    jurisdiction: z.string(),
    bodySlug: z.string(),
    granicusSubdomain: z.string(),
    viewId: z.number().finite(),
    titlePattern: z.string().optional(),
  })
  .strict()
  .readonly();

export type GovAccessArchiveSourceConfig = RequireExplicitKeys<
  Omit<z.infer<typeof GovAccessArchiveSourceConfigSchema>, "govAccessYearPagePaths">
> & {
  readonly yearPagePaths: readonly string[];
};

const GranicusViewRefFragmentSchema = z.object({
  granicusSubdomain: z.string().min(1),
  viewId: z.number().int().positive(),
});

export type GranicusViewRef = RequireExplicitKeys<z.infer<typeof GranicusViewRefFragmentSchema>>;

export function decodeOptionalGranicusViewRef(
  sourceConfig: Readonly<Record<string, unknown>>,
): GranicusViewRef | null {
  const parsed = GranicusViewRefFragmentSchema.safeParse(sourceConfig);
  return parsed.success ? Object.freeze(parsed.data) : null;
}

export function parseGovAccessArchiveSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): GovAccessArchiveSourceConfig {
  const wire = parseStrictSourceConfig(GovAccessArchiveSourceConfigSchema, sourceConfig);
  return {
    baseUrl: wire.baseUrl,
    yearPagePaths: Object.freeze([...wire.govAccessYearPagePaths]),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    granicusSubdomain: wire.granicusSubdomain,
    viewId: wire.viewId,
    titlePattern: decodeOptionalTitlePatternValue(wire.titlePattern),
  };
}
