import {
  finalizeParsedMeeting,
  MeetingType,
  MinutesOwner,
  normalizeMeetingType,
} from "@councilalerts/civic-sources";
import { isBeforeArchiveFloor } from "../archive-floor.js";
import { readLaserficheMinutes } from "../../clients/laserfiche-portal/minutes.js";
import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
  ParsedAgendaItem,
  ParsedMeeting,
} from "@councilalerts/civic-sources";
import type { LaserficheMinutesHost } from "@councilalerts/civic-sources";
import type {
  LaserficheDocument,
  LaserfichePortalClient,
} from "../../clients/laserfiche-portal/client.js";
import type {
  LaserficheMinutesIndex,
  LaserficheMinutesRecord,
} from "../../clients/laserfiche-portal/minutes.js";
import {
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
  requireIndex,
  type PlatformKey,
} from "@councilalerts/shared";

export interface HostedMinutes {
  (date: string, meetingType: MeetingType): string | null;
}

export interface MeetingDocumentAccess {
  (minutesUrl: string | null, own: DownloadAccessOpen | DownloadAccessHeaders): DownloadAccessOpen | DownloadAccessHeaders;
}

export interface MeetingMinutes {
  (listed: string | null, date: string, meetingType: MeetingType): string | null;
}

export function listingFirst(lookup: HostedMinutes | null): MeetingMinutes {
  return (listed, date, meetingType) => listed ?? (lookup === null ? null : lookup(date, meetingType));
}

export interface PrintedMinutes {
  (date: string, meetingType: MeetingType): Promise<readonly ParsedAgendaItem[]> | null;
}

export interface DatedListing {

  readonly date: string;
}

export interface ListingKind<T extends DatedListing> {
  (item: T): MeetingType;
}

export interface HostBinding {
  (host: LaserficheMinutesHost): LaserfichePortalClient;
}

export interface MinutesHostListing<T extends DatedListing> {

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly listed: readonly T[];

  readonly settledAwaiting: readonly T[];

  readonly heldMinutes: () => Promise<ReadonlyMap<string, string>>;

  readonly kindOf: ListingKind<T>;

  readonly keysOf: (item: T) => readonly PlatformKey[];

  readonly floor: string | null;

  readonly through: string | null;

  readonly knownKeys: ReadonlySet<string>;
}

export interface MinutesHostRead<T extends DatedListing> {

  readonly meetingMinutes: MeetingMinutes;

  readonly printedMinutes: PrintedMinutes | null;

  readonly documentAccessFor: MeetingDocumentAccess;

  readonly due: readonly T[];

  readonly unlisted: readonly ParsedMeeting[];
}

const CALL_TO_ORDER = /^CALL TO ORDER\b/i;

function sittingRank(kind: MeetingType): number {
  if (kind === MeetingType.StudySession) {
    return 0;
  }
  return kind === MeetingType.ClosedSession ? 1 : 2;
}

export function sittingItems(
  items: readonly ParsedAgendaItem[],
  kinds: readonly MeetingType[],
  kind: MeetingType,
): readonly ParsedAgendaItem[] {
  const sittings: ParsedAgendaItem[][] = [];
  let sitting: ParsedAgendaItem[] = [];
  for (const item of items) {
    if (sittings.length === 0 || CALL_TO_ORDER.test(item.title)) {
      sitting = [];
      sittings.push(sitting);
    }
    sitting.push(item);
  }
  if (sittings.length < kinds.length) {
    return [];
  }
  const at = [...kinds].sort((a, b) => sittingRank(a) - sittingRank(b)).indexOf(kind);
  return at === kinds.length - 1 ? sittings.slice(at).flat() : requireIndex(sittings, at, "the minutes' sittings");
}

async function walkHostedMinutes(
  host: LaserficheMinutesHost,
  portal: LaserfichePortalClient,
): Promise<LaserficheMinutesIndex> {
  const documents = [];
  for (const folderId of host.documentFolderIds) {
    documents.push(...(await portal.walkDocuments(folderId)));
  }
  return readLaserficheMinutes(documents);
}

function recordedMeetingType(record: LaserficheMinutesRecord): MeetingType {
  return normalizeMeetingType({
    name: record.document.entry.name,
    declared: null,
    cancelled: false,
    printedNotice: null,
    comment: null,
    fileSuffix: record.special ? "SP" : null,
    bodyLabel: null,
    bodyName: null,
  });
}

async function unlistedMeetings<T extends DatedListing>(
  index: LaserficheMinutesIndex,
  portal: LaserfichePortalClient,
  listing: MinutesHostListing<T>,
): Promise<readonly ParsedMeeting[]> {
  const taken = new Set<LaserficheDocument>();
  const takenOn = new Map<string, Set<LaserficheDocument>>();
  const listedOn = new Map<string, number>();
  const listedKeysOn = new Map<string, PlatformKey[]>();
  const listedKinds = new Set<string>();
  let newestListed: string | null = null;
  for (const item of listing.listed) {
    if (newestListed === null || item.date > newestListed) {
      newestListed = item.date;
    }
    const kind = listing.kindOf(item);
    const document = index.minutesFor(item.date, kind);
    if (document !== null) {
      taken.add(document);
      takenOn.set(item.date, (takenOn.get(item.date) ?? new Set<LaserficheDocument>()).add(document));
    }
    listedOn.set(item.date, (listedOn.get(item.date) ?? 0) + 1);
    listedKeysOn.set(item.date, [...(listedKeysOn.get(item.date) ?? []), ...listing.keysOf(item)]);
    listedKinds.add(`${item.date} ${String(kind === MeetingType.Special)}`);
  }

  const accounted = new Map<string, number>();
  const emitted = new Set<string>();
  const meetings: ParsedMeeting[] = [];

  if (newestListed === null) {
    return Object.freeze(meetings);
  }

  const through = listing.through ?? newestListed;
  for (const record of index.records) {
    if (taken.has(record.document) || listedKinds.has(`${record.date} ${String(record.special)}`)) {
      continue;
    }
    const sharing = (listedOn.get(record.date) ?? 0) - (takenOn.get(record.date)?.size ?? 0);
    const accountedOnDate = accounted.get(record.date) ?? 0;
    if (accountedOnDate < sharing) {
      accounted.set(record.date, accountedOnDate + 1);
      continue;
    }
    const key = record.special ? `${record.date} special` : record.date;
    if (
      record.date > through ||
      isBeforeArchiveFloor(record.date, listing.floor) ||
      emitted.has(key) ||
      listing.knownKeys.has(knownPlatformKeyMember(PlatformKeyType.LaserfichePortalMeeting, key))
    ) {
      continue;
    }
    const printed = await portal.readAgenda(record.document.entry);

    if (printed.date !== null && listedKinds.has(`${printed.date} ${String(record.special)}`)) {
      continue;
    }
    emitted.add(key);
    meetings.push(
      finalizeParsedMeeting({
        jurisdiction: listing.jurisdiction,
        bodySlug: listing.bodySlug,
        platform: MeetingPlatform.LaserfichePortal,
        date: record.date,
        startTime: null,
        location: null,
        meetingType: recordedMeetingType(record),
        name: record.document.entry.name,
        agendaUrl: portal.folderUrl(record.document.folderId),
        agendaExtractUrl: null,
        minutesUrl: portal.documentUrl(record.document.entry),
        videoUrl: null,
        platformKeys: [{ keyType: PlatformKeyType.LaserfichePortalMeeting, keyValue: key }],
        agendaItems: printed.items,
        minutesText: null,

        unplacedDocuments: Object.freeze([]),

        documentAccess: portal.documentAccess,
        distinctFrom: listedKeysOn.get(record.date) ?? [],
      }),
    );
  }
  return Object.freeze(meetings);
}

export async function readMinutesHost<T extends DatedListing>(
  host: LaserficheMinutesHost | null,
  bind: HostBinding,
  listing: MinutesHostListing<T>,
): Promise<MinutesHostRead<T>> {
  if (host === null) {
    return { meetingMinutes: listingFirst(null), printedMinutes: null, documentAccessFor: (_minutes, own) => own, due: [], unlisted: [] };
  }
  const portal = bind(host);
  const documentAccessFor: MeetingDocumentAccess = (minutesUrl, own) =>
    minutesUrl !== null && minutesUrl.startsWith(`${host.baseUrl}/`) ? portal.documentAccess : own;
  const index = await walkHostedMinutes(host, portal);
  const hostedMinutes: HostedMinutes = (date, meetingType) => {
    const minutes = index.minutesFor(date, meetingType);
    return minutes === null ? null : portal.documentUrl(minutes.entry);
  };

  const takers = new Map<LaserficheDocument, MeetingType[]>();
  for (const item of listing.listed) {
    const kind = listing.kindOf(item);
    const document = index.minutesFor(item.date, kind);
    if (document !== null) takers.set(document, [...(takers.get(document) ?? []), kind]);
  }

  const reads = new Map<LaserficheDocument, Promise<readonly ParsedAgendaItem[]>>();
  const printedMinutes: PrintedMinutes = (date, meetingType) => {
    const minutes = index.minutesFor(date, meetingType);
    if (minutes === null) {
      return null;
    }

    const kinds = takers.get(minutes) ?? [];
    if (new Set(kinds.map(sittingRank)).size < kinds.length) {
      return null;
    }
    const read = reads.get(minutes) ?? portal.readAgenda(minutes.entry).then((printed) => printed.items);
    reads.set(minutes, read);
    return kinds.length <= 1 ? read : read.then((items) => sittingItems(items, kinds, meetingType));
  };
  const hostedFor = (item: T): string | null => hostedMinutes(item.date, listing.kindOf(item));
  const owns = host.owner === MinutesOwner.Host;
  return {
    meetingMinutes: owns
      ? (listed, date, meetingType): string | null => hostedMinutes(date, meetingType) ?? listed
      : listingFirst(hostedMinutes),
    printedMinutes,
    documentAccessFor,
    due: owns
      ? relinkedMeetings(listing, await listing.heldMinutes(), hostedFor)
      : listing.settledAwaiting.filter((item) => hostedFor(item) !== null),
    unlisted: await unlistedMeetings(index, portal, listing),
  };
}

function relinkedMeetings<T extends DatedListing>(
  listing: MinutesHostListing<T>,
  held: ReadonlyMap<string, string>,
  hostedFor: (item: T) => string | null,
): readonly T[] {
  return listing.listed.filter((item) => {
    const members = listing.keysOf(item).map((key) => knownPlatformKeyMember(key.keyType, key.keyValue));
    const hosted = hostedFor(item);
    return (
      !isBeforeArchiveFloor(item.date, listing.floor) &&
      members.some((member) => listing.knownKeys.has(member)) &&
      hosted !== null &&
      !members.some((member) => held.get(member) === hosted)
    );
  });
}
