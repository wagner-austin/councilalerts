import { requireMember, requireRecord } from "./validation/index.js";

export enum PlatformKeyType {
  GranicusEventId = "granicus_event_id",
  GranicusClipId = "granicus_clip_id",
  YoutubeVideoId = "youtube_video_id",
  LegistarEventId = "legistar_event_id",
  ProvoxMeetingId = "provox_meeting_id",
  OnbaseMtgId = "onbase_mtg_id",
  CivicplusMeetingId = "civicplus_meeting_id",
  CivicClerkEventId = "civicclerk_event_id",
  PrimeGovMeetingId = "primegov_meeting_id",
  EscribeMeetingId = "escribe_meeting_id",
  DestinyAgendaSeq = "destiny_agenda_seq",
  RevizeRecordId = "revize_record_id",
  WordpressYearPageMeeting = "wordpress_year_page_meeting",
  DnnDigitalAssetsMeeting = "dnn_digital_assets_meeting",
  LaserfichePortalMeeting = "laserfiche_portal_meeting",
  AgendaLinkAgendaId = "agendalink_agenda_id",

  LaserficheMeetingFolder = "laserfiche_meeting_folder",

  CivicplusArchiveDocumentId = "civicplus_archive_document_id",

  GovaccessDocumentId = "govaccess_document_id",
}

export interface PlatformKey {
  readonly keyType: PlatformKeyType;
  readonly keyValue: string;
}

export function decodePlatformKey(
  row: Readonly<Record<string, unknown>>,
  field: string,
): PlatformKey {
  const keyType = requireMember(
    row["key_type"],
    `${field}.key_type`,
    PlatformKeyType,
  );
  const rawValue = row["key_value"];
  if (typeof rawValue !== "string") {
    throw new Error(
      `${field}.key_value must be a string, got ${typeof rawValue}`,
    );
  }
  if (rawValue.length === 0) {
    throw new Error(`${field}.key_value must be non-empty`);
  }
  return { keyType, keyValue: rawValue };
}

export function requirePlatformKey(
  input: unknown,
  field: string,
): PlatformKey {
  const record = requireRecord(input, field);
  const keyType = requireMember(
    record["keyType"],
    `${field}.keyType`,
    PlatformKeyType,
  );
  const rawValue = record["keyValue"];
  if (typeof rawValue !== "string") {
    throw new Error(
      `${field}.keyValue must be a string, got ${typeof rawValue}`,
    );
  }
  if (rawValue.length === 0) {
    throw new Error(`${field}.keyValue must be non-empty`);
  }
  return { keyType, keyValue: rawValue };
}

export function encodePlatformKey(key: PlatformKey): {
  readonly key_type: PlatformKeyType;
  readonly key_value: string;
} {
  return Object.freeze({
    key_type: key.keyType,
    key_value: key.keyValue,
  });
}

export function findPlatformKey(
  platformKeys: readonly PlatformKey[],
  keyType: PlatformKeyType,
): string | null {
  return platformKeys.find((k) => k.keyType === keyType)?.keyValue ?? null;
}

export function knownPlatformKeyMember(keyType: PlatformKeyType, keyValue: string): string {
  return `${keyType}:${keyValue}`;
}
