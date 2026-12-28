import { SourceType } from "@councilalerts/shared";
import {
  CivicPlusAgendaCenterSourceConfigSchema,
  CivicPlusArchiveCenterSourceConfigSchema,
  DestinySourceConfigSchema,
  EScribeSourceConfigSchema,
  RevizeSourceConfigSchema,
  parseCivicPlusAgendaCenterSourceConfig,
  parseCivicPlusArchiveCenterSourceConfig,
  parseDestinySourceConfig,
  parseEScribeSourceConfig,
  parseRevizeSourceConfig,
  type CivicPlusAgendaCenterSourceConfig,
  type CivicPlusArchiveCenterSourceConfig,
  type DestinySourceConfig,
  type EScribeSourceConfig,
  type RevizeSourceConfig,
} from "./civicplus-destiny-escribe-revize.js";
import {
  GovAccessArchiveSourceConfigSchema,
  GranicusStructuralSourceConfigSchema,
  decodeOptionalGranicusViewRef,
  parseGovAccessArchiveSourceConfig,
  parseGranicusStructuralSourceConfig,
  type GovAccessArchiveSourceConfig,
  type GranicusStructuralSourceConfig,
  type GranicusViewRef,
} from "./granicus.js";
import {
  AgendaLinkSourceConfigSchema,
  DnnDigitalAssetsSourceConfigSchema,
  LaserficheDatedDocumentsWireSchema,
  LaserficheMeetingFoldersWireSchema,
  WordpressYearPagesSourceConfigSchema,
  laserficheRecordsDate,
  parseAgendaLinkSourceConfig,
  parseDnnDigitalAssetsSourceConfig,
  parseLaserfichePortalSourceConfig,
  parseWordpressYearPagesSourceConfig,
  type AgendaLinkSourceConfig,
  type DnnDigitalAssetsSourceConfig,
  type LaserficheDatedDocumentsConfig,
  type LaserficheMeetingFoldersConfig,
  type LaserfichePortalSourceConfig,
  type WordpressYearPagesSourceConfig,
} from "./laserfiche-agendalink-web.js";
import {
  CivicClerkSourceConfigSchema,
  LegistarSourceConfigSchema,
  PrimeGovSourceConfigSchema,
  parseCivicClerkSourceConfig,
  parseLegistarSourceConfig,
  parsePrimeGovSourceConfig,
  type CivicClerkSourceConfig,
  type LegistarSourceConfig,
  type PrimeGovSourceConfig,
} from "./legistar-civicclerk-primegov.js";
import {
  OnBaseObpaSourceConfigSchema,
  OnBaseStructuralSourceConfigSchema,
  ProvoxStructuralSourceConfigSchema,
  YoutubeChannelSourceConfigSchema,
  parseOnBaseObpaSourceConfig,
  parseOnBaseStructuralSourceConfig,
  parseProvoxStructuralSourceConfig,
  parseYoutubeChannelSourceConfig,
  type OnBaseObpaSourceConfig,
  type OnBaseStructuralSourceConfig,
  type ProvoxStructuralSourceConfig,
  type YoutubeChannelSourceConfig,
} from "./onbase-provox-youtube.js";

export {
  decodeAgendaCenterAgendaHost,
  decodeOpenCitiesAgendaHost,
  type AgendaCenterAgendaHost,
  type OpenCitiesAgendaHost,
} from "./agenda-host.js";
export { decodeMinutesApprovalSource } from "./minutes-approvals.js";
export { decodeMinutesHost, type LaserficheMinutesHost } from "./minutes-host.js";
export {
  AgendaLinkSourceConfigSchema,
  CivicClerkSourceConfigSchema,
  CivicPlusAgendaCenterSourceConfigSchema,
  CivicPlusArchiveCenterSourceConfigSchema,
  DestinySourceConfigSchema,
  DnnDigitalAssetsSourceConfigSchema,
  EScribeSourceConfigSchema,
  GovAccessArchiveSourceConfigSchema,
  GranicusStructuralSourceConfigSchema,
  LaserficheDatedDocumentsWireSchema,
  LaserficheMeetingFoldersWireSchema,
  LegistarSourceConfigSchema,
  OnBaseObpaSourceConfigSchema,
  OnBaseStructuralSourceConfigSchema,
  PrimeGovSourceConfigSchema,
  ProvoxStructuralSourceConfigSchema,
  RevizeSourceConfigSchema,
  WordpressYearPagesSourceConfigSchema,
  YoutubeChannelSourceConfigSchema,
  decodeOptionalGranicusViewRef,
  laserficheRecordsDate,
  parseAgendaLinkSourceConfig,
  parseCivicClerkSourceConfig,
  parseCivicPlusAgendaCenterSourceConfig,
  parseCivicPlusArchiveCenterSourceConfig,
  parseDestinySourceConfig,
  parseDnnDigitalAssetsSourceConfig,
  parseEScribeSourceConfig,
  parseGovAccessArchiveSourceConfig,
  parseGranicusStructuralSourceConfig,
  parseLaserfichePortalSourceConfig,
  parseLegistarSourceConfig,
  parseOnBaseObpaSourceConfig,
  parseOnBaseStructuralSourceConfig,
  parsePrimeGovSourceConfig,
  parseProvoxStructuralSourceConfig,
  parseRevizeSourceConfig,
  parseWordpressYearPagesSourceConfig,
  parseYoutubeChannelSourceConfig,
};
export type {
  AgendaLinkSourceConfig,
  CivicClerkSourceConfig,
  CivicPlusAgendaCenterSourceConfig,
  CivicPlusArchiveCenterSourceConfig,
  DestinySourceConfig,
  DnnDigitalAssetsSourceConfig,
  EScribeSourceConfig,
  GovAccessArchiveSourceConfig,
  GranicusStructuralSourceConfig,
  GranicusViewRef,
  LaserficheDatedDocumentsConfig,
  LaserficheMeetingFoldersConfig,
  LaserfichePortalSourceConfig,
  LegistarSourceConfig,
  OnBaseObpaSourceConfig,
  OnBaseStructuralSourceConfig,
  PrimeGovSourceConfig,
  ProvoxStructuralSourceConfig,
  RevizeSourceConfig,
  WordpressYearPagesSourceConfig,
  YoutubeChannelSourceConfig,
};

export interface SourceConfigBySourceType {
  readonly [SourceType.AgendaLinkStructural]: AgendaLinkSourceConfig;
  readonly [SourceType.CivicClerkStructural]: CivicClerkSourceConfig;
  readonly [SourceType.CivicplusArchiveStructural]: CivicPlusArchiveCenterSourceConfig;
  readonly [SourceType.CivicplusStructural]: CivicPlusAgendaCenterSourceConfig;
  readonly [SourceType.DestinyStructural]: DestinySourceConfig;
  readonly [SourceType.DnnDigitalAssetsStructural]: DnnDigitalAssetsSourceConfig;
  readonly [SourceType.EscribeStructural]: EScribeSourceConfig;
  readonly [SourceType.GovaccessArchiveStructural]: GovAccessArchiveSourceConfig;
  readonly [SourceType.GranicusStructural]: GranicusStructuralSourceConfig;
  readonly [SourceType.LaserfichePortalStructural]: LaserfichePortalSourceConfig;
  readonly [SourceType.LegistarStructural]: LegistarSourceConfig;
  readonly [SourceType.OnbaseObpa]: OnBaseObpaSourceConfig;
  readonly [SourceType.OnbaseStructural]: OnBaseStructuralSourceConfig;
  readonly [SourceType.PrimeGovStructural]: PrimeGovSourceConfig;
  readonly [SourceType.ProvoxStructural]: ProvoxStructuralSourceConfig;
  readonly [SourceType.RevizeStructural]: RevizeSourceConfig;
  readonly [SourceType.WordpressYearPagesStructural]: WordpressYearPagesSourceConfig;
  readonly [SourceType.YoutubeChannel]: YoutubeChannelSourceConfig;
}

export type SourceConfigDecoders = {
  readonly [K in SourceType]: (
    sourceConfig: Readonly<Record<string, unknown>>,
  ) => SourceConfigBySourceType[K];
};

export const SOURCE_CONFIG_DECODERS: SourceConfigDecoders = Object.freeze({
  [SourceType.AgendaLinkStructural]: parseAgendaLinkSourceConfig,
  [SourceType.CivicClerkStructural]: parseCivicClerkSourceConfig,
  [SourceType.CivicplusArchiveStructural]: parseCivicPlusArchiveCenterSourceConfig,
  [SourceType.CivicplusStructural]: parseCivicPlusAgendaCenterSourceConfig,
  [SourceType.DestinyStructural]: parseDestinySourceConfig,
  [SourceType.DnnDigitalAssetsStructural]: parseDnnDigitalAssetsSourceConfig,
  [SourceType.EscribeStructural]: parseEScribeSourceConfig,
  [SourceType.GovaccessArchiveStructural]: parseGovAccessArchiveSourceConfig,
  [SourceType.GranicusStructural]: parseGranicusStructuralSourceConfig,
  [SourceType.LaserfichePortalStructural]: parseLaserfichePortalSourceConfig,
  [SourceType.LegistarStructural]: parseLegistarSourceConfig,
  [SourceType.OnbaseObpa]: parseOnBaseObpaSourceConfig,
  [SourceType.OnbaseStructural]: parseOnBaseStructuralSourceConfig,
  [SourceType.PrimeGovStructural]: parsePrimeGovSourceConfig,
  [SourceType.ProvoxStructural]: parseProvoxStructuralSourceConfig,
  [SourceType.RevizeStructural]: parseRevizeSourceConfig,
  [SourceType.WordpressYearPagesStructural]: parseWordpressYearPagesSourceConfig,
  [SourceType.YoutubeChannel]: parseYoutubeChannelSourceConfig,
});

export function decodeSourceConfig<K extends SourceType>(
  sourceType: K,
  sourceConfig: Readonly<Record<string, unknown>>,
): SourceConfigBySourceType[K] {
  return SOURCE_CONFIG_DECODERS[sourceType](sourceConfig);
}
