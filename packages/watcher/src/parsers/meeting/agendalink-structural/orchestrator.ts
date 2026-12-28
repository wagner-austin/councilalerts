import {
  AGENDA_PACKET_ITEM_TITLE,
  listedRecording,
  OPEN_DOWNLOAD_ACCESS,
  otherDocumentsItems,
  parseAgendaLinkSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { agendaLinkFileItem } from "../../../clients/agendalink/files.js";
import { AgendaLinkPublishStatus } from "../../../clients/agendalink/listing.js";
import { createRealAgendaLinkClient } from "../../../clients/agendalink/client.js";
import {
  laserficheEntryPartsReader,
  withLaserficheEntryParts,
} from "../../../clients/laserfiche-portal/entry-parts.js";
import { renderAgendaLinkMinutes } from "../../../clients/agendalink/minutes.js";
import type { AgendaLinkAgenda } from "../../../clients/agendalink/agenda.js";
import type { AgendaLinkClient } from "../../../clients/agendalink/client.js";
import type { AgendaLinkMeeting } from "../../../clients/agendalink/listing.js";
import type { AgendaLinkMinutes } from "../../../clients/agendalink/minutes.js";
import type { AgendaLinkPacketReading } from "../../../clients/agendalink/packet.js";
import type { AgendaLinkSourceConfig, ParsedAgendaItem, ParsedAttachment, ParsedMeeting } from "@councilalerts/civic-sources";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
} from "@councilalerts/shared";

import type {
  ListedPlatformFile,
  MeetingDraft,
  PlatformAdapter,
  PlatformPolicy,
  PlatformResolution,
  RawPlatformFile,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { insertAddedItems, itemAction, readAddenda, readingAttachments, type ReadAddendum } from "./addenda.js";
import { fileAttachment, readTopicDocuments } from "./topics.js";

const NO_TOPICS: ReadonlyMap<number, readonly ParsedAttachment[]> = new Map();

const log = createStructuredLogger("watcher");

interface BodyMeeting {
  readonly meeting: AgendaLinkMeeting;
  readonly prefix: string;
}

interface ReadPacket {
  readonly url: string;
  readonly reading: AgendaLinkPacketReading;
}

interface ItemDocuments {
  readonly packet: ReadPacket | null;
  readonly whole: ReadPacket | null;
  readonly topics: ReadonlyMap<number, readonly ParsedAttachment[]>;
}

function placesNoFile(packet: ReadPacket): boolean {
  return packet.reading.documents.size === 0;
}

function yearsToList(firstYear: number, nowMs: number): readonly number[] {
  const last = new Date(nowMs).getUTCFullYear() + 1;
  return Array.from({ length: Math.max(last - firstYear + 1, 0) }, (_, i) => firstYear + i);
}

function publishesMinutesAsData(meeting: AgendaLinkMeeting): boolean {
  return meeting.status === AgendaLinkPublishStatus.Minutes && meeting.minutesPdfUrl === null;
}

function memberOf(meeting: AgendaLinkMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.AgendaLinkAgendaId, meeting.id);
}

function meetingDate(chosen: BodyMeeting): string {
  return chosen.meeting.date;
}

function rawFile(url: string, title: string): RawPlatformFile {
  return {
    url,
    classificationUrl: new URL(url).pathname,
    title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
}

function rawListedFile(url: string, title: string): ListedPlatformFile {
  return { kind: "raw", file: rawFile(url, title) };
}

function buildDraft(
  client: AgendaLinkClient,
  chosen: BodyMeeting,
  agenda: AgendaLinkAgenda,
  minutes: AgendaLinkMinutes | null,
  documents: ItemDocuments,
  addenda: readonly ReadAddendum[],
  config: AgendaLinkSourceConfig,
  policy: PlatformPolicy,
  afterFinalize: MeetingDraft["afterFinalize"],
): MeetingDraft {
  const { meeting, prefix } = chosen;
  const { packet, whole, topics } = documents;
  const addendumUrls = new Set(addenda.map((addendum) => addendum.file.url));
  const files = agenda.files
    .filter((file) => !addendumUrls.has(file.url))
    .map((file) => ({ file, index: agendaLinkFileItem(file.name, agenda.items) }));
  const items: ParsedAgendaItem[] = agenda.items.map((item, index) => ({
    number: item.number,
    title: item.title,
    section: item.section,
    action: itemAction(item.actions),
    description: null,
    attachments: [
      ...(packet === null ? [] : readingAttachments(packet.url, packet.reading, index)),
      ...(topics.get(index) ?? []),
      ...addenda.flatMap((addendum) => readingAttachments(addendum.file.url, addendum.reading.reading, index)),
      ...files.filter((f) => f.index === index).map((f) => fileAttachment(f.file, policy)),
    ],
  }));
  insertAddedItems(items, addenda, agenda.items.length);
  const unplacedFiles = files.filter((f) => f.index === null).map((f) => f.file);
  if (whole !== null) {
    items.push({
      number: "",
      title: AGENDA_PACKET_ITEM_TITLE,
      section: null,
      action: null,
      description: null,
      attachments: [policy.attachment(rawFile(whole.url, AGENDA_PACKET_ITEM_TITLE))],
    });
  }
  items.push(...otherDocumentsItems(unplacedFiles.map((file) => fileAttachment(file, policy))));
  const listed = [
    ...addenda.flatMap((addendum) => addendum.reading.reading.unplaced),
    ...unplacedFiles.map((file) => file.name),
  ];
  const listedFiles: ListedPlatformFile[] = [
    ...(meeting.agendaPdfUrl === null ? [] : [rawListedFile(meeting.agendaPdfUrl, "Agenda")]),
    ...(meeting.minutesPdfUrl === null ? [] : [rawListedFile(meeting.minutesPdfUrl, "Minutes")]),
    ...(whole === null ? [] : [rawListedFile(whole.url, AGENDA_PACKET_ITEM_TITLE)]),
    ...files.map((f): ListedPlatformFile => rawListedFile(f.file.url, f.file.name)),
    ...[...topics.values()].flatMap((list): readonly ListedPlatformFile[] => list.map((file) => ({ kind: "parsed", file }))),
  ];
  return {
    meeting: {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      platform: MeetingPlatform.AgendaLink,
      date: meeting.date,
      startTime: null,
      location: null,
      name: meeting.board,
      agendaUrl: client.meetingUrl(meeting.id),
      agendaExtractUrl: meeting.agendaPdfUrl,
      minutesUrl: meeting.minutesPdfUrl,
      videoUrl: meeting.videoUrl,
      platformKeys: [{ keyType: PlatformKeyType.AgendaLinkAgendaId, keyValue: meeting.id }],
      agendaItems: items,
      minutesText: minutes === null ? null : renderAgendaLinkMinutes(minutes),
      unplacedDocuments: packet === null || placesNoFile(packet) ? listed : [...packet.reading.unplaced, ...listed],
      unservedDocuments: [],
      itemsDeferTo: null,
      distinctFrom: [],
      documentAccess: OPEN_DOWNLOAD_ACCESS,
      videoPassword: "",
      scheduled: false,
      scheduledLinks: null,
    },
    typeEvidence: {
      name: meeting.board,
      declared: meeting.meetingType,
      cancelled: meeting.status === AgendaLinkPublishStatus.Canceled,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: prefix,
      bodyName: null,
    },
    listedFiles: { kind: "read", files: listedFiles, omissions: [] },
    afterFinalize,
  };
}

async function readPacket(
  client: AgendaLinkClient,
  meeting: AgendaLinkMeeting,
  agenda: AgendaLinkAgenda,
  config: AgendaLinkSourceConfig,
): Promise<ReadPacket | null> {
  const url = meeting.agendaPacketUrl;
  if (url === null) {
    return null;
  }
  const reading = await client.readPacket(url, meeting.date, agenda.items);
  if (reading === null) {
    log(
      "info",
      `agendalink[${config.jurisdiction}]: ${meeting.date} ${meeting.id}'s packet URL serves no PDF; the meeting is read as publishing no packet`,
    );
    return null;
  }
  if (reading.documents.size === 0) {
    log(
      "info",
      `agendalink[${config.jurisdiction}]: ${meeting.date} ${meeting.id}'s packet places none of the ${String(reading.unplaced.length)} files it binds on an item`,
    );
  } else if (reading.unplaced.length > 0) {
    log(
      "info",
      `agendalink[${config.jurisdiction}]: ${meeting.date} ${meeting.id}'s packet binds ${String(reading.unplaced.length)} files no item's report precedes: ${reading.unplaced.join("; ")}`,
    );
  }
  return { url, reading };
}

export const AGENDALINK_ADAPTER: PlatformAdapter<BodyMeeting> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseAgendaLinkSourceConfig(sourceConfig);
    const client = createRealAgendaLinkClient(config.jurisdiction, config.baseUrl, config.siteUrl, config.client, ctx.httpClient);

    const chosen: BodyMeeting[] = [];
    let drafts = 0;
    for (const year of yearsToList(config.firstYear, ctx.nowMs())) {
      for (const meeting of await client.listYear(year)) {
        const prefix = config.boardPrefixes.find((p) => meeting.board.startsWith(p));
        if (prefix === undefined) {
          continue;
        }
        if (meeting.status === AgendaLinkPublishStatus.Draft) {
          drafts += 1;
        } else {
          chosen.push({ meeting, prefix });
        }
      }
    }
    log(
      "info",
      `agendalink[${config.jurisdiction}]: ${String(chosen.length)} published meetings of ${config.boardPrefixes.join(", ")}; ${String(drafts)} drafts left for a later poll`,
    );

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: chosen,
      observation: summarizeSourceObservation(chosen, meetingDate, (c) =>
        listedRecording(c.meeting.videoUrl, memberOf(c.meeting)),
      ),
      dateOf: meetingDate,
      membersOf: (c) => [memberOf(c.meeting)],
      reread: () => false,
      prepare: async ({ known: knownKeys, sinceFloor }): Promise<PlatformResolution<BodyMeeting>> => {
        const settledWithMinutes = sinceFloor.filter(
          (c) => knownKeys.has(memberOf(c.meeting)) && publishesMinutesAsData(c.meeting),
        );
        const minutesDue = new Set<string>();
        if (settledWithMinutes.length > 0) {
          const awaiting = await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
          for (const c of settledWithMinutes) {
            if (awaiting.has(memberOf(c.meeting))) minutesDue.add(c.meeting.id);
          }
          log(
            "info",
            `agendalink[${config.jurisdiction}]: ${String(minutesDue.size)} of ${String(settledWithMinutes.length)} settled meetings with minutes as data still await them and are re-read`,
          );
        }
        const entryParts = laserficheEntryPartsReader(
          config.jurisdiction,
          ctx.httpClient,
          ctx.wafFiles,
          ctx.getWholeRenderRefusals,
        );
        const due = sinceFloor.filter((c) => !knownKeys.has(memberOf(c.meeting)) || minutesDue.has(c.meeting.id));
        return {
          entries: due,
          after: null,
          finish: null,
          supplemental: [],
          read: async (entry): Promise<MeetingDraft> => {
            const agenda = await client.getAgenda(entry.meeting.id);
            if (agenda.unprinted.length > 0) {
              log(
                "info",
                `agendalink[${config.jurisdiction}]: ${entry.meeting.date} ${entry.meeting.id} holds ${String(agenda.unprinted.length)} topics its agenda does not print: ${agenda.unprinted.join("; ")}`,
              );
            }
            const minutes = publishesMinutesAsData(entry.meeting) ? await client.getMinutes(entry.meeting.id) : null;
            const packet = await readPacket(client, entry.meeting, agenda, config);
            let topics: ReadonlyMap<number, readonly ParsedAttachment[]> = NO_TOPICS;
            if (packet === null || placesNoFile(packet)) {
              topics = await readTopicDocuments(client, entry.meeting, agenda, config.jurisdiction, policy);
            }
            const whole = packet !== null && placesNoFile(packet) ? packet : null;
            if (whole !== null) {
              log(
                "info",
                `agendalink[${config.jurisdiction}]: ${entry.meeting.date} ${entry.meeting.id}'s packet places no file on an item and is carried whole`,
              );
            }
            const addenda = await readAddenda(client, entry.meeting, agenda, config.jurisdiction);
            return buildDraft(
              client,
              entry,
              agenda,
              minutes,
              { packet, whole, topics },
              addenda,
              config,
              policy,
              (finalized): Promise<ParsedMeeting> => withLaserficheEntryParts(finalized, entryParts),
            );
          },
        };
      },
    };
  },
};

export const parseAgendaLinkStructural = buildPlatformParser(AGENDALINK_ADAPTER);
