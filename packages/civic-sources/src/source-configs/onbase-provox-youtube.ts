import { z } from "zod";
import {
  MINUTES_APPROVAL_WIRE_FIELDS,
  NON_EMPTY_STRING_ARRAY,
  POSITIVE_INT_ARRAY,
  decodeOptionalTitlePatternValue,
  parseStrictSourceConfig,
  validateMinutesApprovalWireFields,
  type RequireExplicitKeys,
} from "./_primitives.js";

export const OnBaseStructuralSourceConfigSchema = z
  .object({
    instanceCode: z.string(),
    baseUrl: z.string(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    obpaAgency: z.string().optional(),
    meetingTypeNamePrefixes: NON_EMPTY_STRING_ARRAY,
    searchMeetingTypeIds: POSITIVE_INT_ARRAY.optional(),
  })
  .strict()
  .readonly();

export type OnBaseStructuralSourceConfig = RequireExplicitKeys<
  z.infer<typeof OnBaseStructuralSourceConfigSchema>
>;

export function parseOnBaseStructuralSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): OnBaseStructuralSourceConfig {
  const wire = parseStrictSourceConfig(OnBaseStructuralSourceConfigSchema, sourceConfig);
  const obpaAgency =
    wire.obpaAgency !== undefined && wire.obpaAgency.length > 0 ? wire.obpaAgency : undefined;
  return {
    instanceCode: wire.instanceCode,
    baseUrl: wire.baseUrl,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    obpaAgency,
    meetingTypeNamePrefixes: Object.freeze([...wire.meetingTypeNamePrefixes]),
    searchMeetingTypeIds:
      wire.searchMeetingTypeIds === undefined
        ? undefined
        : Object.freeze([...wire.searchMeetingTypeIds]),
  };
}

export const OnBaseObpaSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    docTypeId: z.number().finite(),
    searchText: z.string(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    agency: z.string().optional(),
  })
  .strict()
  .readonly();

export type OnBaseObpaSourceConfig = RequireExplicitKeys<
  z.infer<typeof OnBaseObpaSourceConfigSchema>
>;

export function parseOnBaseObpaSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): OnBaseObpaSourceConfig {
  const wire = parseStrictSourceConfig(OnBaseObpaSourceConfigSchema, sourceConfig);
  const agency =
    wire.agency !== undefined && wire.agency.length > 0 ? wire.agency : undefined;
  return {
    baseUrl: wire.baseUrl,
    docTypeId: wire.docTypeId,
    searchText: wire.searchText,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    agency,
  };
}

export const ProvoxStructuralSourceConfigSchema = z
  .object({
    agendasuiteCity: z.string(),
    body: z.string(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    years: z
      .array(
        z
          .number({ error: "must be an integer" })
          .int({ error: "must be an integer" })
          .min(1900, { error: "must be in 1900-9999" })
          .max(9999, { error: "must be in 1900-9999" }),
        { error: "must be a non-empty array of calendar years" },
      )
      .min(1, { error: "must be a non-empty array" })
      .readonly(),
    organizationId: z.string().optional(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type ProvoxStructuralSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof ProvoxStructuralSourceConfigSchema>,
    "organizationId" | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
>;

export function parseProvoxStructuralSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): ProvoxStructuralSourceConfig {
  const wire = parseStrictSourceConfig(ProvoxStructuralSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    agendasuiteCity: wire.agendasuiteCity,
    body: wire.body,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
    years: Object.freeze([...new Set(wire.years)].sort((a, b) => a - b)),
  };
}

export const YoutubeChannelSourceConfigSchema = z
  .object({
    channelId: z.string(),
    titlePattern: z.string().optional(),
  })
  .strict()
  .readonly();

export type YoutubeChannelSourceConfig = RequireExplicitKeys<
  Omit<z.infer<typeof YoutubeChannelSourceConfigSchema>, "titlePattern">
> & {
  readonly titlePattern?: string;
};

export function parseYoutubeChannelSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): YoutubeChannelSourceConfig {
  const wire = parseStrictSourceConfig(YoutubeChannelSourceConfigSchema, sourceConfig);
  const titlePattern = decodeOptionalTitlePatternValue(wire.titlePattern);
  return {
    channelId: wire.channelId,
    ...(titlePattern === undefined ? {} : { titlePattern }),
  };
}
