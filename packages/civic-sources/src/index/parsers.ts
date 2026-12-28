export {
  AttachmentKind,
  isNoticePosting,
  isProceduralNotice,
  isProceduralNoticeMeeting,
} from "../parsers/meeting-types/attachment-kind.js";
export { assertScheduledMeetingLinks } from "../parsers/meeting-types/scheduled-links.js";
export { freshAttachment } from "../parsers/meeting-types/attachment.js";
export { pageSpanSuffix, requirePageSpan } from "../parsers/meeting-types/page-span.js";
export { finalizeParsedMeeting } from "../parsers/meeting-types/digest.js";
export { isTestMeeting } from "../parsers/meeting-types/test-meeting.js";
export {
  normalizeMeetingLocation,
  parseWallClockTime,
  requireNullableNonBlankText,
  requireNullableWallClockTime,
} from "../parsers/meeting-types/dates.js";
export type { ScheduledMeetingLinks } from "../parsers/meeting-types/scheduled-links.js";
export type { PageSpan } from "../parsers/meeting-types/page-span.js";
export type { ParsedAgendaItem } from "../parsers/meeting-types/agenda-item.js";
export type { ParsedAttachment } from "../parsers/meeting-types/attachment.js";
export type { ParsedMeeting } from "../parsers/meeting-types/meeting.js";
export {
  MeetingType,
  meetingTypeNamed,
  meetingTypesNamed,
  normalizeMeetingType,
  recordingSitting,
  requireMeetingType,
} from "../parsers/meeting/meeting-type.js";
export type {
  PrintedMeetingEvidence,
} from "../parsers/meeting/meeting-type.js";

export { normaliseNumber } from "../parsers/meeting/item-number.js";

export { extractIsoDates } from "../parsers/meeting/minutes-file-dates.js";

export {
  assessMinutesContent,
  assessMinutesContentWithSittings,
  MinutesContentReason,
  MINUTES_CONTENT_RULE_VERSION,
} from "../parsers/meeting/minutes-content.js";

export type {
  MinutesContentPage,
} from "../parsers/meeting/minutes-content.js";
export { isWrappedProseLine, recordedMinutesSittings } from "../parsers/meeting/minutes-sittings.js";
export type { RecordedMinutesSitting } from "../parsers/meeting/minutes-sittings.js";

export {
  corroborateMisheadedMinutes,
  MinutesCorroborationProof,
} from "../parsers/meeting/minutes-misheaded-date.js";
export {
  LITIGATION_AGENDA_PAGE_CAPTION_SQL,
  LITIGATION_AGENDA_PAGE_HEADING_SQL,
  MAX_AGENDA_OUTLINE_PAGES,
  MAX_LITIGATION_AGENDA_PAGE,
} from "../parsers/meeting/minutes-agenda-evidence.js";

export type {
  ApprovedMinutesCorroboration,
  CorroboratedMinutesAssessment,
} from "../parsers/meeting/minutes-misheaded-date.js";
export type { MeetingAgendaEvidence } from "../parsers/meeting/minutes-agenda-evidence.js";

export {
  buildMinutesFilesByDate,
  LoneMinutesReport,
  MINUTES_SPELLING_PATTERN,
  minutesApprovalDeclarations,
  minutesApprovalsOfItems,
  minutesApprovalsOfParsedItems,
  minutesUrlForSession,
  NO_MINUTES_APPROVAL_DECLARATIONS,
  plainMinutesFiles,
  namesOtherBody,
} from "../parsers/meeting/minutes-by-date.js";

export type {
  MinutesApproval,
  MinutesApprovalAttachment,
  MinutesApprovalDeclarations,
  MinutesApprovalFile,
  MinutesApprovalSource,
} from "../parsers/meeting/minutes-by-date.js";

export { approvedMinutesOf } from "../parsers/meeting/approved-minutes.js";

export type {
  ApprovingMeeting,
  MeetingAwaitingMinutes,
} from "../parsers/meeting/approved-minutes.js";

export {
  OPEN_DOWNLOAD_ACCESS,
  encodeDownloadAccess,
  makeHeadersDownloadAccess,
} from "../parsers/download-access.js";

export type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
} from "../parsers/download-access.js";

export { AgendaHost } from "../source-registry/types/agenda-host.js";
export { GranicusAgendaHost } from "../source-registry/types/granicus-agenda-host.js";
export { MinutesOwner } from "../source-registry/types/minutes-host.js";
export type {
  GranicusLegistarRecordings,
} from "../source-registry/types/granicus-legistar-recordings.js";
export {
  SOURCE_CONFIG_DECODERS,
  decodeMinutesApprovalSource,
  decodeMinutesHost,
  decodeOptionalGranicusViewRef,
  decodeSourceConfig,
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
} from "../source-configs/index.js";
export type {
  AgendaLinkSourceConfig,
  CivicClerkSourceConfig,
  EScribeSourceConfig,
  LaserficheDatedDocumentsConfig,
  LaserficheMeetingFoldersConfig,
  LaserficheMinutesHost,
  OpenCitiesAgendaHost,
  PrimeGovSourceConfig,
  YoutubeChannelSourceConfig,
} from "../source-configs/index.js";

export {
  summarizeSharedArchiveObservation,
  summarizeSourceObservation,
} from "../parsers/source-observation.js";

export type { SourceObservation } from "../parsers/source-observation.js";

export {
  decodeListedRecording,
  encodeListedRecording,
  listedRecording,
  recordedRunColumns,
} from "../parsers/listed-recordings.js";

export type { ListedRecording } from "../parsers/listed-recordings.js";

export { UnfiledReason, decodeUnfiledListing, encodeUnfiledListing } from "../parsers/unfiled-listings.js";

export type { UnfiledListing } from "../parsers/unfiled-listings.js";

export {
  ADDITIONAL_DOCUMENTS_ITEM_TITLE,
  AGENDA_PACKET_ITEM_TITLE,
  DOCUMENT_HOLDER_ITEM_TITLES,
  MEETING_DOCUMENTS_ITEM_TITLE,
  meetingDocumentsItem,
  OTHER_DOCUMENTS_ITEM,
  otherDocumentsItems,
  UNSECTIONED_ITEM_TITLE,
} from "../parsers/document-holders.js";
