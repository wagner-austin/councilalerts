import { type PlatformKeyType, requireExecMatch, requireIndex } from "@councilalerts/shared";
import { z } from "zod";
import { LaserficheLayout, decodeLaserficheLayout } from "../clients/laserfiche-portal/layout.js";
import type { FileRootMove } from "../source-registry/types/file-root-move.js";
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
  OPEN_CITIES_HOST_WIRE_FIELDS,
  decodeOpenCitiesAgendaHost,
  type OpenCitiesAgendaHost,
} from "./agenda-host.js";

const LASERFICHE_BASE_WIRE_FIELDS = {
  baseUrl: z.string(),
  laserficheRepo: z.string(),
  jurisdiction: z.string(),
  bodySlug: z.string(),
  laserficheLastMeetingDate: z.string().nullable().optional(),
  laserficheItemsDeferTo: z.string().optional(),
  ...MINUTES_APPROVAL_WIRE_FIELDS,
} as const;

export const LaserficheDatedDocumentsWireSchema = z
  .object({
    ...LASERFICHE_BASE_WIRE_FIELDS,
    laserficheLayout: z.literal(LaserficheLayout.DatedDocuments),
    laserficheDocumentFolderIds: POSITIVE_INT_ARRAY,
    laserficheReportFolderId: z.number().finite(),
    ...OPEN_CITIES_HOST_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export const LaserficheMeetingFoldersWireSchema = z
  .object({
    ...LASERFICHE_BASE_WIRE_FIELDS,
    laserficheLayout: z.literal(LaserficheLayout.MeetingFolders),
    laserficheMeetingsFolderId: z.number().finite(),
  })
  .strict()
  .readonly();

export type LaserficheDatedDocumentsConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof LaserficheDatedDocumentsWireSchema>,
    | "laserficheRepo"
    | "laserficheLayout"
    | "laserficheDocumentFolderIds"
    | "laserficheReportFolderId"
    | "laserficheLastMeetingDate"
    | "laserficheItemsDeferTo"
    | keyof typeof OPEN_CITIES_HOST_WIRE_FIELDS
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly repo: string;
  readonly layout: LaserficheLayout.DatedDocuments;
  readonly documentFolderIds: readonly number[];
  readonly reportFolderId: number;
  readonly agendaHost: OpenCitiesAgendaHost | null;
  readonly lastMeetingDate: string | null;
  readonly itemsDeferTo: PlatformKeyType | null;
};

export type LaserficheMeetingFoldersConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof LaserficheMeetingFoldersWireSchema>,
    | "laserficheRepo"
    | "laserficheLayout"
    | "laserficheMeetingsFolderId"
    | "laserficheLastMeetingDate"
    | "laserficheItemsDeferTo"
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly repo: string;
  readonly layout: LaserficheLayout.MeetingFolders;
  readonly meetingsFolderId: number;
  readonly lastMeetingDate: string | null;
  readonly itemsDeferTo: PlatformKeyType | null;
};

export type LaserfichePortalSourceConfig =
  | LaserficheDatedDocumentsConfig
  | LaserficheMeetingFoldersConfig;

export function laserficheRecordsDate(
  config: LaserfichePortalSourceConfig,
  date: string,
): boolean {
  return config.lastMeetingDate === null || date <= config.lastMeetingDate;
}

export function parseLaserfichePortalSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): LaserfichePortalSourceConfig {
  const layout = decodeLaserficheLayout(sourceConfig);
  if (layout === LaserficheLayout.DatedDocuments) {
    const wire = parseStrictSourceConfig(LaserficheDatedDocumentsWireSchema, sourceConfig);
    validateMinutesApprovalWireFields(wire);
    return {
      baseUrl: wire.baseUrl,
      repo: wire.laserficheRepo,
      layout,
      documentFolderIds: Object.freeze([...wire.laserficheDocumentFolderIds]),
      reportFolderId: wire.laserficheReportFolderId,
      agendaHost: decodeOpenCitiesAgendaHost(sourceConfig),
      lastMeetingDate: decodeLastMeetingDateValue(
        wire.laserficheLastMeetingDate,
        "laserficheLastMeetingDate",
      ),
      itemsDeferTo: decodeDeferToValue(wire.laserficheItemsDeferTo, "laserficheItemsDeferTo"),
      jurisdiction: wire.jurisdiction,
      bodySlug: wire.bodySlug,
    };
  }
  if (sourceConfig["agendaHost"] !== undefined) {
    throw new Error("AGENDA_HOST_UNSUPPORTED: a meeting-folders Laserfiche source reads no agendaHost");
  }
  const wire = parseStrictSourceConfig(LaserficheMeetingFoldersWireSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    baseUrl: wire.baseUrl,
    repo: wire.laserficheRepo,
    layout,
    meetingsFolderId: wire.laserficheMeetingsFolderId,
    lastMeetingDate: decodeLastMeetingDateValue(
      wire.laserficheLastMeetingDate,
      "laserficheLastMeetingDate",
    ),
    itemsDeferTo: decodeDeferToValue(wire.laserficheItemsDeferTo, "laserficheItemsDeferTo"),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}

export const AgendaLinkSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    agendaLinkSiteUrl: z.string(),
    agendaLinkClient: z.string(),
    agendaLinkFirstYear: z.number().finite(),
    meetingTypeNamePrefixes: NON_EMPTY_STRING_ARRAY,
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type AgendaLinkSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof AgendaLinkSourceConfigSchema>,
    | "agendaLinkSiteUrl"
    | "agendaLinkClient"
    | "agendaLinkFirstYear"
    | "meetingTypeNamePrefixes"
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly siteUrl: string;
  readonly client: string;
  readonly firstYear: number;
  readonly boardPrefixes: readonly string[];
};

export function parseAgendaLinkSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): AgendaLinkSourceConfig {
  const wire = parseStrictSourceConfig(AgendaLinkSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    baseUrl: wire.baseUrl,
    siteUrl: wire.agendaLinkSiteUrl,
    client: wire.agendaLinkClient,
    firstYear: wire.agendaLinkFirstYear,
    boardPrefixes: Object.freeze([...wire.meetingTypeNamePrefixes]),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}

export const DnnDigitalAssetsSourceConfigSchema = z
  .object({
    url: z.string(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type DnnDigitalAssetsSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof DnnDigitalAssetsSourceConfigSchema>,
    "url" | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly pageUrl: string;
};

export function parseDnnDigitalAssetsSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): DnnDigitalAssetsSourceConfig {
  const wire = parseStrictSourceConfig(DnnDigitalAssetsSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  return {
    pageUrl: wire.url,
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}

export const WordpressYearPagesSourceConfigSchema = z
  .object({
    baseUrl: z.string(),
    titlePattern: z.string(),
    wordpressRetiredFileRoots: NON_EMPTY_STRING_ARRAY.optional(),
    wordpressCurrentFileRoots: NON_EMPTY_STRING_ARRAY.optional(),
    jurisdiction: z.string(),
    bodySlug: z.string(),
    ...MINUTES_APPROVAL_WIRE_FIELDS,
  })
  .strict()
  .readonly();

export type WordpressYearPagesSourceConfig = RequireExplicitKeys<
  Omit<
    z.infer<typeof WordpressYearPagesSourceConfigSchema>,
    | "titlePattern"
    | "wordpressRetiredFileRoots"
    | "wordpressCurrentFileRoots"
    | keyof typeof MINUTES_APPROVAL_WIRE_FIELDS
  >
> & {
  readonly yearPageTitle: RegExp;
  readonly fileRootMoves: readonly FileRootMove[];
};

function decodeFileRootMoves(
  retired: readonly string[] | undefined,
  current: readonly string[] | undefined,
): readonly FileRootMove[] {
  if (retired === undefined && current === undefined) {
    return Object.freeze([]);
  }
  if (retired === undefined) {
    throw new Error("WORDPRESS_YEAR_PAGES_CONFIG_INVALID: wordpressCurrentFileRoots is declared without its pair");
  }
  if (current === undefined) {
    throw new Error("WORDPRESS_YEAR_PAGES_CONFIG_INVALID: wordpressRetiredFileRoots is declared without its pair");
  }
  if (retired.length !== current.length) {
    throw new Error(
      `WORDPRESS_YEAR_PAGES_CONFIG_INVALID: ${String(retired.length)} retired file roots against ${String(current.length)} current ones`,
    );
  }
  return Object.freeze(
    retired.map((root, i) => ({
      retired: root,
      current: requireIndex(current, i, "wordpressCurrentFileRoots"),
    })),
  );
}

export function parseWordpressYearPagesSourceConfig(
  sourceConfig: Readonly<Record<string, unknown>>,
): WordpressYearPagesSourceConfig {
  const wire = parseStrictSourceConfig(WordpressYearPagesSourceConfigSchema, sourceConfig);
  validateMinutesApprovalWireFields(wire);
  const yearPageTitle = new RegExp(wire.titlePattern, "i");
  const groups = requireExecMatch(new RegExp(`${wire.titlePattern}|`).exec(""), "titlePattern").length - 1;
  if (groups === 0) {
    throw new Error(
      `WORDPRESS_YEAR_PAGES_CONFIG_INVALID: titlePattern ${JSON.stringify(wire.titlePattern)} has no group for the year`,
    );
  }
  return {
    baseUrl: wire.baseUrl,
    yearPageTitle,
    fileRootMoves: decodeFileRootMoves(wire.wordpressRetiredFileRoots, wire.wordpressCurrentFileRoots),
    jurisdiction: wire.jurisdiction,
    bodySlug: wire.bodySlug,
  };
}
