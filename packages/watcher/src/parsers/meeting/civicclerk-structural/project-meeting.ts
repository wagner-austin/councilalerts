import {
  createRealCivicPlusAgendaCenterClient,
} from "../../../clients/civicplus-agendacenter/client.js";
import {
  finalizeParsedMeeting,
  OPEN_DOWNLOAD_ACCESS,
} from "@councilalerts/civic-sources";
import type { AgendaCenterPublication } from "../../../clients/civicplus-agendacenter/outline.js";
import type { CivicClerkAgenda } from "../../../clients/civicclerk/items.js";
import type { CivicClerkClient } from "../../../clients/civicclerk/client.js";
import type { CivicClerkEvent } from "../../../clients/civicclerk/decode.js";
import type { CivicClerkSourceConfig } from "@councilalerts/civic-sources";
import type {
  CivicPlusAgendaCenterClient,
} from "../../../clients/civicplus-agendacenter/client.js";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import {
  createStructuredLogger,
  MeetingPlatform,
  PlatformKeyType,
} from "@councilalerts/shared";

import type { ParserContext } from "../../registry.js";
import { bindHostedAgenda, projectHostedAgendaItems, type HostedAgenda } from "../hosted-agenda.js";
import type { ListedPlatformFile, MeetingDraft, PlatformPolicy } from "../platform-adapter.js";

import {
  AGENDA_FILE_TYPE,
  eventDate,
  eventName,
  eventStartMinutes,
  eventStartTime,
  MINUTES_FILE_TYPE,
  minutesRecordedFor,
  PACKET_FILE_TYPE,
  publishedFileUrl,
} from "./listing.js";

export const NO_TREE: CivicClerkAgenda = Object.freeze({ items: Object.freeze([]) });

const TREE_PLACES_ALL: readonly string[] = Object.freeze([]);
const MINUTES_ALONE: readonly string[] = Object.freeze([]);

const log = createStructuredLogger("watcher");

export interface EventItems {
  readonly items: ParsedMeeting["agendaItems"];
  readonly unplacedDocuments: readonly string[] | null;
  readonly agendaFileUrl: string | null;
}

export interface AgendaHostReader {
  readonly agenda: HostedAgenda;
  readonly client: CivicPlusAgendaCenterClient;
}

async function readHostedItems(
  event: CivicClerkEvent,
  host: AgendaHostReader,
  prefetchedHosted: ReadonlyMap<number, AgendaCenterPublication>,
  resolveType: PlatformPolicy["meetingType"],
): Promise<EventItems | null> {
  let hosted: AgendaCenterPublication | null = prefetchedHosted.get(event.id) ?? null;
  if (hosted === null) {
    hosted = await host.agenda({
      date: eventDate(event),
      startMinutes: eventStartMinutes(event),
      meetingType: resolveType({
        name: eventName(event),
        declared: null,
        cancelled: false,
        printedNotice: null,
        comment: null,
        fileSuffix: null,
        bodyLabel: null,
        bodyName: null,
      }),
    });
  }
  if (hosted === null) {
    return null;
  }
  const printed = await host.client.readAgenda(hosted.agendaUrl);
  return {
    items: [...printed.items, ...projectHostedAgendaItems(hosted.items)],
    unplacedDocuments: printed.unplaced,
    agendaFileUrl: hosted.agendaUrl,
  };
}

export async function readEventItems(
  event: CivicClerkEvent,
  client: CivicClerkClient,
  config: CivicClerkSourceConfig,
  host: AgendaHostReader | null,
  events: readonly CivicClerkEvent[],
  prefetchedTrees: ReadonlyMap<number, CivicClerkAgenda>,
  prefetchedHosted: ReadonlyMap<number, AgendaCenterPublication>,
  resolveType: PlatformPolicy["meetingType"],
): Promise<EventItems | null> {
  const agenda = event.publishedFiles.find((f) => f.type === AGENDA_FILE_TYPE);
  const packet = event.publishedFiles.find((f) => f.type === PACKET_FILE_TYPE);
  let tree = prefetchedTrees.get(event.id);
  if (tree === undefined) {
    if (event.agendaId > 0) {
      tree = await client.fetchAgendaItems(event.agendaId, {
        agendaFileId: agenda === undefined ? null : agenda.fileId,
        packetFileId: packet === undefined ? null : packet.fileId,
      });
    } else {
      tree = NO_TREE;
    }
  }
  const listsNothing = event.publishedFiles.length === 0;
  if (listsNothing && tree.items.length === 0 && host !== null) {
    const hosted = await readHostedItems(event, host, prefetchedHosted, resolveType);
    if (hosted !== null) {
      return hosted;
    }
  }
  const printedFile = agenda ?? packet;
  const minutes = event.publishedFiles.find((f) => f.type === MINUTES_FILE_TYPE);
  if (tree.items.length === 0 && printedFile === undefined && minutes !== undefined) {
    const recorded = await client.fetchAgendaFileItems(minutes.fileId, null);
    const meeting = minutesRecordedFor(event, recorded.date, events);
    if (meeting !== null) {
      log(
        "warn",
        `civicclerk[${config.jurisdiction}]: ${eventDate(event)} event ${String(event.id)} publishes only minutes that print ${eventDate(meeting)}, the meeting event ${String(meeting.id)} publishes minutes for, so it is left out as a misfiled copy`,
      );
      return null;
    }
    return { items: recorded.items, unplacedDocuments: recorded.unplaced === null ? MINUTES_ALONE : recorded.unplaced, agendaFileUrl: null };
  }
  if (tree.items.length > 0 || printedFile === undefined) {
    return {
      items: tree.items,
      unplacedDocuments: event.agendaId > 0 || listsNothing ? TREE_PLACES_ALL : null,
      agendaFileUrl: agenda === undefined ? null : client.meetingFileUrl(agenda.fileId),
    };
  }
  const printed = await client.fetchAgendaFileItems(
    printedFile.fileId,
    packet === undefined || packet === printedFile ? null : packet.fileId,
  );
  return { items: printed.items, unplacedDocuments: printed.unplaced, agendaFileUrl: client.meetingFileUrl(printedFile.fileId) };
}

export function buildCivicClerkMeetingDraft(
  event: CivicClerkEvent,
  read: EventItems,
  config: CivicClerkSourceConfig,
  client: CivicClerkClient,
  videoUrl: string | null,
): MeetingDraft {
  const name = eventName(event);
  const publishedListedFiles: readonly ListedPlatformFile[] = event.publishedFiles
    .filter((f) => f.type !== PACKET_FILE_TYPE)
    .map((f): ListedPlatformFile => {
      const url = client.meetingFileUrl(f.fileId);
      return {
        kind: "raw",
        file: {
          url,
          classificationUrl: f.name,
          title: f.name,
          pages: null,
          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        },
      };
    });
  const itemFiles: readonly ListedPlatformFile[] = read.items.flatMap((item) =>
    item.attachments.map((file): ListedPlatformFile => ({ kind: "parsed", file })),
  );
  return {
    meeting: {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      platform: MeetingPlatform.CivicClerk,
      date: eventDate(event),
      startTime: eventStartTime(event),
      location: event.location,
      name,
      agendaUrl: client.portalEventUrl(event.id),
      agendaExtractUrl: read.agendaFileUrl,
      minutesUrl: publishedFileUrl(event, MINUTES_FILE_TYPE, client),
      videoUrl,
      platformKeys: [
        { keyType: PlatformKeyType.CivicClerkEventId, keyValue: String(event.id) },
      ],
      agendaItems: read.items,
      minutesText: null,
      unplacedDocuments: read.unplacedDocuments,
      unservedDocuments: [],
      itemsDeferTo: null,
      distinctFrom: [],
      documentAccess: OPEN_DOWNLOAD_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence: {
      name,
      declared: null,
      cancelled: false,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName: null,
    },
    listedFiles: {
      kind: "read",
      files: [...publishedListedFiles, ...itemFiles],
      omissions: [],
    },
    afterFinalize: null,
  };
}

export function agendaHostReader(config: CivicClerkSourceConfig, ctx: ParserContext): AgendaHostReader | null {
  if (config.agendaHost === null) {
    return null;
  }
  const client = createRealCivicPlusAgendaCenterClient(config.agendaHost.baseUrl, config.jurisdiction, ctx.httpClient);
  return { agenda: bindHostedAgenda(client, config.agendaHost.categoryId), client };
}

export function projectScheduledCivicClerkEventToMeeting(
  event: CivicClerkEvent,
  config: CivicClerkSourceConfig,
  resolveType: PlatformPolicy["meetingType"],
): ParsedMeeting {
  const name = eventName(event);
  return finalizeParsedMeeting({
    jurisdiction: config.jurisdiction,
    bodySlug: config.bodySlug,
    platform: MeetingPlatform.CivicClerk,
    date: eventDate(event),
    startTime: eventStartTime(event),
    location: event.location,
    meetingType: resolveType({
      name,
      declared: null,
      cancelled: false,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName: null,
    }),
    name,
    agendaUrl: null,
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: [
      { keyType: PlatformKeyType.CivicClerkEventId, keyValue: String(event.id) },
    ],
    agendaItems: [],
    minutesText: null,
    unplacedDocuments: null,
    documentAccess: OPEN_DOWNLOAD_ACCESS,
    scheduled: true,
  });
}
