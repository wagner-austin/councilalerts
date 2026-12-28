import type { PlatformKeyType } from "@councilalerts/shared";
import { z } from "zod";
import {
  MINUTES_APPROVAL_WIRE_FIELDS,
  NON_EMPTY_STRING_ARRAY,
  POSITIVE_INT_ARRAY,
  decodeDeferToValue,
  decodeLastMeetingDateValue,
  parseStrictSourceConfig,
  validateMinutesApprovalWireFields,
  type RequireExplicitKeys,
} from "./_primitives.js";
import {
  LASERFICHE_MINUTES_HOST_WIRE_FIELDS,
  decodeMinutesHost,
  type LaserficheMinutesHost,
} from "./minutes-host.js";

export const CivicPlusAgendaCenterSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    agendaCenterCategoryId: z.number().finite(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...LASERFICHE_MINUTES_HOST_WIRE_FIELDS,
    ...MINUTES_APPROVAL_WIRE_FIELDS,
    agendaCenterLastMeetingDate: z.string().nullable().optional(),
    agendaCenterItemsDeferTo: z.string().optional(),
  })
  .strict()
  .readonly();

export type CivicPlusAgendaCenterSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof CivicPlusAgendaCenterSourceConfigSchema>,
    | keyof typeof LASERFICHE_MINUTES_HOST_WIRE_FIELDS
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
    | "agendaCenterLastMeetingDate"
    | "agendaCenterItemsDeferTo"
  >
> & {
  readonly minutesHost: LaserficheMinutesHost | null;
  readonly lastMeetingDate: string | null;
  readonly itemsDeferTo: PlatformKeyType | null;
};

export function parseCivicPlusAgendaCenterSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): CivicPlusAgendaCenterSourceConfig {
  const wire = parseStrictSourceConfig(CivicPlusAgendaCenterSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    baseUrl: wire.baseUrl,
    agendaCenterCategoryId: wire.agendaCenterCategoryId,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    minutesHost: decodeMinutesHost(sourceConfig),
    lastMeetingDate: decodeLastMeetingDateValue(
      wire.agendaCenterLastMeetingDate,
      "agendaCenterLastMeetingDate",
    ),
    itemsDeferTo: decodeDeferToValue(wire.agendaCenterItemsDeferTo, "agendaCenterItemsDeferTo"),
  };
}

export const CivicPlusArchiveCenterSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    archiveCenterAgendaModuleIds: POSITIVE_INT_ARRAY,
    archiveCenterMinutesModuleIds: POSITIVE_INT_ARRAY,
    jurisdiction: z.string(),
    bodySlug: z.string(),
  })
  .strict()
  .readonly();

export type CivicPlusArchiveCenterSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof CivicPlusArchiveCenterSourceConfigSchema>,
    "archiveCenterAgendaModuleIds" | "archiveCenterMinutesModuleIds"
  >
> & {
  readonly agendaModuleIds: readonly number[];
  readonly minutesModuleIds: readonly number[];
};

export function parseCivicPlusArchiveCenterSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): CivicPlusArchiveCenterSourceConfig {
  const wire = parseStrictSourceConfig(CivicPlusArchiveCenterSourceConfigSchema, sourceConfig);
  return {
    baseUrl: wire.baseUrl,
    agendaModuleIds: Object.freeze([...wire.archiveCenterAgendaModuleIds]),
    minutesModuleIds: Object.freeze([...wire.archiveCenterMinutesModuleIds]),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}

export const DestinySourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    destinyAgencyId: z.string(),
    destinyMeetingType: z.string(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type DestinySourceConfig = RequireExplicitKeys<
  Omit<z.infer<typeof DestinySourceConfigSchema>, keyof typeof MINUTES_APPROVAL_WIRE_FIELDS>
>;

export function parseDestinySourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): DestinySourceConfig {
  const wire = parseStrictSourceConfig(DestinySourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    baseUrl: wire.baseUrl,
    destinyAgencyId: wire.destinyAgencyId,
    destinyMeetingType: wire.destinyMeetingType,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}

export const EScribeSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    escribeMeetingTypes: NON_EMPTY_STRING_ARRAY,
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type EScribeSourceConfig = RequireExplicitKeys<
  Omit<z.infer<typeof EScribeSourceConfigSchema>, keyof typeof MINUTES_APPROVAL_WIRE_FIELDS>
>;

export function parseEScribeSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): EScribeSourceConfig {
  const wire = parseStrictSourceConfig(EScribeSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    baseUrl: wire.baseUrl,
    escribeMeetingTypes: Object.freeze([...wire.escribeMeetingTypes]),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}

export const RevizeSourceConfigSchema = z
  .object({
    revizeListingUrl: z.string(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type RevizeSourceConfig = RequireExplicitKeys<
  Omit<z.infer<typeof RevizeSourceConfigSchema>, keyof typeof MINUTES_APPROVAL_WIRE_FIELDS>
>;

export function parseRevizeSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): RevizeSourceConfig {
  const wire = parseStrictSourceConfig(RevizeSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    revizeListingUrl: wire.revizeListingUrl,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}
