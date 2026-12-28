import { MeetingPlatform } from "./meeting-platform.js";
import { PlatformKeyType } from "./platform-keys.js";

export enum SourceType {
  AgendaLinkStructural = "agendalink_structural",
  CivicClerkStructural = "civicclerk_structural",
  CivicplusArchiveStructural = "civicplus_archive_structural",
  CivicplusStructural = "civicplus_structural",
  DestinyStructural = "destiny_structural",
  DnnDigitalAssetsStructural = "dnn_digital_assets_structural",
  EscribeStructural = "escribe_structural",
  GovaccessArchiveStructural = "govaccess_archive_structural",
  GranicusStructural = "granicus_structural",
  LaserfichePortalStructural = "laserfiche_portal_structural",
  LegistarStructural = "legistar_structural",
  OnbaseObpa = "onbase_obpa",
  OnbaseStructural = "onbase_structural",
  PrimeGovStructural = "primegov_structural",
  ProvoxStructural = "provox_structural",
  RevizeStructural = "revize_structural",
  WordpressYearPagesStructural = "wordpress_year_pages_structural",
  YoutubeChannel = "youtube_channel",
}

export interface KeyTypeRevision {
  readonly keyType: PlatformKeyType;
  readonly parseRevision: number;
}

export type SourceTranscriptionKey = PlatformKeyType | "from-layout" | null;

export interface SourceTypeDescriptor {

  readonly platform: MeetingPlatform | null;

  readonly listingKeys: readonly KeyTypeRevision[] | null;

  readonly feedKey: KeyTypeRevision | null;

  readonly transcriptionKey: SourceTranscriptionKey;
}

export interface PlatformCatalog {

  readonly parseRevisions: Readonly<Record<PlatformKeyType, number>>;

  readonly listingKeyTypes: Readonly<Record<SourceType, readonly [PlatformKeyType, ...PlatformKeyType[]] | null>>;

  readonly platforms: readonly MeetingPlatform[];

  readonly keyTypes: readonly PlatformKeyType[];
}

export const SOURCE_TYPE_DESCRIPTORS: Readonly<Record<SourceType, SourceTypeDescriptor>> = Object.freeze({
  [SourceType.AgendaLinkStructural]: Object.freeze({
    platform: MeetingPlatform.AgendaLink,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.AgendaLinkAgendaId, parseRevision: 14 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.AgendaLinkAgendaId,
  }),
  [SourceType.CivicClerkStructural]: Object.freeze({
    platform: MeetingPlatform.CivicClerk,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.CivicClerkEventId, parseRevision: 51 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.CivicClerkEventId,
  }),
  [SourceType.CivicplusArchiveStructural]: Object.freeze({
    platform: MeetingPlatform.Civicplus,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.CivicplusArchiveDocumentId, parseRevision: 28 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.CivicplusArchiveDocumentId,
  }),
  [SourceType.CivicplusStructural]: Object.freeze({
    platform: MeetingPlatform.Civicplus,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.CivicplusMeetingId, parseRevision: 40 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.CivicplusMeetingId,
  }),
  [SourceType.DestinyStructural]: Object.freeze({
    platform: MeetingPlatform.Destiny,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.DestinyAgendaSeq, parseRevision: 13 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.DestinyAgendaSeq,
  }),
  [SourceType.DnnDigitalAssetsStructural]: Object.freeze({
    platform: MeetingPlatform.DnnDigitalAssets,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.DnnDigitalAssetsMeeting, parseRevision: 34 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.DnnDigitalAssetsMeeting,
  }),
  [SourceType.EscribeStructural]: Object.freeze({
    platform: MeetingPlatform.Escribe,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.EscribeMeetingId, parseRevision: 27 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.EscribeMeetingId,
  }),
  [SourceType.GovaccessArchiveStructural]: Object.freeze({
    platform: MeetingPlatform.Granicus,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.GovaccessDocumentId, parseRevision: 28 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.GovaccessDocumentId,
  }),
  [SourceType.GranicusStructural]: Object.freeze({
    platform: MeetingPlatform.Granicus,
    listingKeys: Object.freeze([
      Object.freeze({ keyType: PlatformKeyType.GranicusClipId, parseRevision: 58 }),
      Object.freeze({ keyType: PlatformKeyType.GranicusEventId, parseRevision: 8 }),
    ]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.GranicusClipId,
  }),
  [SourceType.LaserfichePortalStructural]: Object.freeze({
    platform: MeetingPlatform.LaserfichePortal,
    listingKeys: Object.freeze([
      Object.freeze({ keyType: PlatformKeyType.LaserfichePortalMeeting, parseRevision: 32 }),
      Object.freeze({ keyType: PlatformKeyType.LaserficheMeetingFolder, parseRevision: 14 }),
    ]),
    feedKey: null,
    transcriptionKey: "from-layout",
  }),
  [SourceType.LegistarStructural]: Object.freeze({
    platform: MeetingPlatform.Legistar,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.LegistarEventId, parseRevision: 34 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.LegistarEventId,
  }),
  [SourceType.OnbaseObpa]: Object.freeze({
    platform: MeetingPlatform.Onbase,
    listingKeys: null,
    feedKey: null,
    transcriptionKey: null,
  }),
  [SourceType.OnbaseStructural]: Object.freeze({
    platform: MeetingPlatform.Onbase,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.OnbaseMtgId, parseRevision: 19 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.OnbaseMtgId,
  }),
  [SourceType.PrimeGovStructural]: Object.freeze({
    platform: MeetingPlatform.PrimeGov,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.PrimeGovMeetingId, parseRevision: 37 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.PrimeGovMeetingId,
  }),
  [SourceType.ProvoxStructural]: Object.freeze({
    platform: MeetingPlatform.ProvoxIcompass,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.ProvoxMeetingId, parseRevision: 37 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.ProvoxMeetingId,
  }),
  [SourceType.RevizeStructural]: Object.freeze({
    platform: MeetingPlatform.Revize,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.RevizeRecordId, parseRevision: 36 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.RevizeRecordId,
  }),
  [SourceType.WordpressYearPagesStructural]: Object.freeze({
    platform: MeetingPlatform.WordpressYearPages,
    listingKeys: Object.freeze([Object.freeze({ keyType: PlatformKeyType.WordpressYearPageMeeting, parseRevision: 34 })]),
    feedKey: null,
    transcriptionKey: PlatformKeyType.WordpressYearPageMeeting,
  }),
  [SourceType.YoutubeChannel]: Object.freeze({
    platform: null,
    listingKeys: null,
    feedKey: Object.freeze({ keyType: PlatformKeyType.YoutubeVideoId, parseRevision: 0 }),
    transcriptionKey: PlatformKeyType.YoutubeVideoId,
  }),
});

export const RETIRED_BODY_PLATFORMS: ReadonlySet<MeetingPlatform> = Object.freeze(
  new Set<MeetingPlatform>([
    MeetingPlatform.Simbli,
    MeetingPlatform.IrvineDrupal,
    MeetingPlatform.Streamline,
    MeetingPlatform.SquarespaceMeeting,
    MeetingPlatform.JoomlaJevents,
    MeetingPlatform.OcfaAzureBlob,
    MeetingPlatform.WordpressMeetingArchive,
  ]),
);

function recordKeyRevision(
  revisions: Map<PlatformKeyType, number>,
  owner: string,
  entry: KeyTypeRevision,
): void {
  if (!Number.isInteger(entry.parseRevision) || entry.parseRevision < 0) {
    throw new Error(
      `PLATFORM_DESCRIPTOR_REVISION_INVALID: ${owner} declares parseRevision ${String(entry.parseRevision)} for '${entry.keyType}'; must be a non-negative integer`,
    );
  }
  if (revisions.has(entry.keyType)) {
    throw new Error(
      `PLATFORM_DESCRIPTOR_KEY_DUPLICATE: PlatformKeyType '${entry.keyType}' is declared more than once (duplicate on ${owner})`,
    );
  }
  revisions.set(entry.keyType, entry.parseRevision);
}

function requireKeyRevision(revisions: ReadonlyMap<PlatformKeyType, number>, keyType: PlatformKeyType): number {
  const value = revisions.get(keyType);
  if (value === undefined) {
    throw new Error(
      `PLATFORM_DESCRIPTOR_KEY_MISSING: no descriptor declares PlatformKeyType '${keyType}'`,
    );
  }
  return value;
}

function indexSourceDescriptor(
  sourceDescriptors: Readonly<Partial<Record<SourceType, SourceTypeDescriptor>>>,
  revisions: Map<PlatformKeyType, number>,
  activePlatforms: Set<MeetingPlatform>,
  sourceType: SourceType,
): readonly [PlatformKeyType, ...PlatformKeyType[]] | null {
  const descriptor = sourceDescriptors[sourceType];
  if (descriptor === undefined) {
    throw new Error(
      `PLATFORM_DESCRIPTOR_SOURCE_MISSING: SourceType '${sourceType}' has no descriptor in SOURCE_TYPE_DESCRIPTORS`,
    );
  }
  if (descriptor.platform !== null) {
    activePlatforms.add(descriptor.platform);
  }
  const ownedKeys = new Set<PlatformKeyType>();
  let listingTuple: readonly [PlatformKeyType, ...PlatformKeyType[]] | null = null;
  if (descriptor.listingKeys !== null) {
    const first = descriptor.listingKeys[0];
    if (first === undefined) {
      throw new Error(
        `PLATFORM_DESCRIPTOR_EMPTY_LISTING_KEYS: SourceType '${sourceType}' declares an empty listingKeys array; use null for non-listing sources`,
      );
    }
    const keyList: [PlatformKeyType, ...PlatformKeyType[]] = [first.keyType];
    recordKeyRevision(revisions, sourceType, first);
    ownedKeys.add(first.keyType);
    for (const extra of descriptor.listingKeys.slice(1)) {
      recordKeyRevision(revisions, sourceType, extra);
      ownedKeys.add(extra.keyType);
      keyList.push(extra.keyType);
    }
    listingTuple = Object.freeze(keyList);
  }
  if (descriptor.feedKey !== null) {
    recordKeyRevision(revisions, sourceType, descriptor.feedKey);
    ownedKeys.add(descriptor.feedKey.keyType);
  }
  if (
    descriptor.transcriptionKey !== null &&
    descriptor.transcriptionKey !== "from-layout" &&
    !ownedKeys.has(descriptor.transcriptionKey)
  ) {
    throw new Error(
      `PLATFORM_DESCRIPTOR_TRANSCRIPTION_KEY_UNKNOWN: SourceType '${sourceType}' declares transcriptionKey '${descriptor.transcriptionKey}', which is not among its own keys`,
    );
  }
  return listingTuple;
}

export function buildPlatformCatalog(
  sourceDescriptors: Readonly<Partial<Record<SourceType, SourceTypeDescriptor>>>,
  retiredBodyPlatforms: ReadonlySet<MeetingPlatform>,
): PlatformCatalog {
  const revisions = new Map<PlatformKeyType, number>();
  const activePlatforms = new Set<MeetingPlatform>();

  const listingKeyTypes: Readonly<Record<SourceType, readonly [PlatformKeyType, ...PlatformKeyType[]] | null>> =
    Object.freeze({
      [SourceType.AgendaLinkStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.AgendaLinkStructural),
      [SourceType.CivicClerkStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.CivicClerkStructural),
      [SourceType.CivicplusArchiveStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.CivicplusArchiveStructural),
      [SourceType.CivicplusStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.CivicplusStructural),
      [SourceType.DestinyStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.DestinyStructural),
      [SourceType.DnnDigitalAssetsStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.DnnDigitalAssetsStructural),
      [SourceType.EscribeStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.EscribeStructural),
      [SourceType.GovaccessArchiveStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.GovaccessArchiveStructural),
      [SourceType.GranicusStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.GranicusStructural),
      [SourceType.LaserfichePortalStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.LaserfichePortalStructural),
      [SourceType.LegistarStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.LegistarStructural),
      [SourceType.OnbaseObpa]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.OnbaseObpa),
      [SourceType.OnbaseStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.OnbaseStructural),
      [SourceType.PrimeGovStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.PrimeGovStructural),
      [SourceType.ProvoxStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.ProvoxStructural),
      [SourceType.RevizeStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.RevizeStructural),
      [SourceType.WordpressYearPagesStructural]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.WordpressYearPagesStructural),
      [SourceType.YoutubeChannel]: indexSourceDescriptor(sourceDescriptors, revisions, activePlatforms, SourceType.YoutubeChannel),
    });

  for (const platform of Object.values(MeetingPlatform)) {
    const hasActiveSource = activePlatforms.has(platform);
    const isRetiredBodyOnly = retiredBodyPlatforms.has(platform);
    if (hasActiveSource && isRetiredBodyOnly) {
      throw new Error(
        `PLATFORM_DESCRIPTOR_PLATFORM_ACTIVE_AND_RETIRED: MeetingPlatform '${platform}' owns an active source type and cannot also appear in RETIRED_BODY_PLATFORMS`,
      );
    }
    if (!hasActiveSource && !isRetiredBodyOnly) {
      throw new Error(
        `PLATFORM_DESCRIPTOR_PLATFORM_EMPTY: MeetingPlatform '${platform}' declares no active source type and is not listed in RETIRED_BODY_PLATFORMS`,
      );
    }
  }

  const parseRevisions: Readonly<Record<PlatformKeyType, number>> = Object.freeze({
    [PlatformKeyType.GranicusEventId]: requireKeyRevision(revisions, PlatformKeyType.GranicusEventId),
    [PlatformKeyType.GranicusClipId]: requireKeyRevision(revisions, PlatformKeyType.GranicusClipId),
    [PlatformKeyType.YoutubeVideoId]: requireKeyRevision(revisions, PlatformKeyType.YoutubeVideoId),
    [PlatformKeyType.LegistarEventId]: requireKeyRevision(revisions, PlatformKeyType.LegistarEventId),
    [PlatformKeyType.ProvoxMeetingId]: requireKeyRevision(revisions, PlatformKeyType.ProvoxMeetingId),
    [PlatformKeyType.OnbaseMtgId]: requireKeyRevision(revisions, PlatformKeyType.OnbaseMtgId),
    [PlatformKeyType.CivicplusMeetingId]: requireKeyRevision(revisions, PlatformKeyType.CivicplusMeetingId),
    [PlatformKeyType.CivicClerkEventId]: requireKeyRevision(revisions, PlatformKeyType.CivicClerkEventId),
    [PlatformKeyType.PrimeGovMeetingId]: requireKeyRevision(revisions, PlatformKeyType.PrimeGovMeetingId),
    [PlatformKeyType.EscribeMeetingId]: requireKeyRevision(revisions, PlatformKeyType.EscribeMeetingId),
    [PlatformKeyType.DestinyAgendaSeq]: requireKeyRevision(revisions, PlatformKeyType.DestinyAgendaSeq),
    [PlatformKeyType.RevizeRecordId]: requireKeyRevision(revisions, PlatformKeyType.RevizeRecordId),
    [PlatformKeyType.WordpressYearPageMeeting]: requireKeyRevision(revisions, PlatformKeyType.WordpressYearPageMeeting),
    [PlatformKeyType.DnnDigitalAssetsMeeting]: requireKeyRevision(revisions, PlatformKeyType.DnnDigitalAssetsMeeting),
    [PlatformKeyType.LaserfichePortalMeeting]: requireKeyRevision(revisions, PlatformKeyType.LaserfichePortalMeeting),
    [PlatformKeyType.AgendaLinkAgendaId]: requireKeyRevision(revisions, PlatformKeyType.AgendaLinkAgendaId),
    [PlatformKeyType.LaserficheMeetingFolder]: requireKeyRevision(revisions, PlatformKeyType.LaserficheMeetingFolder),
    [PlatformKeyType.CivicplusArchiveDocumentId]: requireKeyRevision(revisions, PlatformKeyType.CivicplusArchiveDocumentId),
    [PlatformKeyType.GovaccessDocumentId]: requireKeyRevision(revisions, PlatformKeyType.GovaccessDocumentId),
  });

  return Object.freeze({
    parseRevisions,
    listingKeyTypes,
    platforms: Object.freeze(Object.values(MeetingPlatform)),
    keyTypes: Object.freeze(Object.values(PlatformKeyType)),
  });
}

export const PLATFORM_CATALOG: PlatformCatalog = buildPlatformCatalog(
  SOURCE_TYPE_DESCRIPTORS,
  RETIRED_BODY_PLATFORMS,
);
