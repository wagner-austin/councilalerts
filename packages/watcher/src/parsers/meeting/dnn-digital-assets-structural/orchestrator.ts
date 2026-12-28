import {
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  parseDnnDigitalAssetsSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { NO_PRINTED_AGENDA, printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import {
  awaitsMinutes,
  DnnDocumentRole,
  joinMinutesToDay,
  minutesFiledAlone,
  readDnnMeetings,
} from "../../../clients/dnn-digital-assets/meetings.js";
import { createRealDnnDigitalAssetsClient } from "../../../clients/dnn-digital-assets/client.js";
import type { DnnDigitalAssetsClient } from "../../../clients/dnn-digital-assets/client.js";
import type { DnnDocument, DnnMeeting } from "../../../clients/dnn-digital-assets/meetings.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
} from "@councilalerts/shared";
import type { MeetingDraft, PlatformAdapter, PlatformResolution, RawPlatformFile } from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

const log = createStructuredLogger("watcher");

interface ResolvedDocument {
  readonly document: DnnDocument;
  readonly url: string;
}

async function fileUrlOnce(
  client: DnnDigitalAssetsClient,
  urls: Map<number, string>,
  document: DnnDocument,
): Promise<string> {
  const held = urls.get(document.fileId);
  if (held !== undefined) {
    return held;
  }
  const url = await client.fileUrl(document.page, document.fileId);
  urls.set(document.fileId, url);
  return url;
}

async function resolveDocuments(
  client: DnnDigitalAssetsClient,
  urls: Map<number, string>,
  meeting: DnnMeeting,
): Promise<readonly ResolvedDocument[]> {
  const resolved: ResolvedDocument[] = [];
  for (const document of meeting.documents) {
    resolved.push({ document, url: await fileUrlOnce(client, urls, document) });
  }
  return resolved;
}

function agendaOf(resolved: readonly ResolvedDocument[]): ResolvedDocument | undefined {
  return resolved.find((r) => r.document.role === DnnDocumentRole.Agenda);
}

function rawListedFile(resolved: ResolvedDocument): RawPlatformFile {
  return {
    url: resolved.url,
    classificationUrl: new URL(resolved.url).pathname,
    title: resolved.document.title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
}

interface MisdatedMinutesJoin {
  readonly meetings: readonly DnnMeeting[];
  readonly joined: ReadonlySet<string>;
}

async function joinMisdatedMinutes(
  client: DnnDigitalAssetsClient,
  urls: Map<number, string>,
  read: readonly DnnMeeting[],
  isUnseen: (meeting: DnnMeeting) => boolean,
  isHeld: (meeting: DnnMeeting) => boolean,
): Promise<MisdatedMinutesJoin> {
  let meetings = read;
  const joined = new Set<string>();
  for (const meeting of read.filter(isUnseen)) {
    const minutes = minutesFiledAlone(meeting);
    if (minutes === null) {
      continue;
    }
    const days = new Set(meetings.filter((m) => isHeld(m) && awaitsMinutes(m)).map(meetingDate));
    const day = await client.readMinutesDay(await fileUrlOnce(client, urls, minutes), days);
    if (day === null) {
      continue;
    }
    const join = joinMinutesToDay(meetings, meeting, day);
    meetings = join.meetings;
    if (join.target !== null) {
      joined.add(join.target);
    }
  }
  return { meetings, joined };
}

function meetingDate(meeting: DnnMeeting): string {
  return meeting.date;
}

function memberOf(meeting: DnnMeeting): string {
  return knownPlatformKeyMember(PlatformKeyType.DnnDigitalAssetsMeeting, meeting.key);
}

export const DNN_DIGITAL_ASSETS_ADAPTER: PlatformAdapter<DnnMeeting> = {
  async open(sourceConfig, ctx) {
    const config = parseDnnDigitalAssetsSourceConfig(sourceConfig);
    const client = createRealDnnDigitalAssetsClient(config.jurisdiction, ctx.httpClient);

    const walked = await client.walkBody(config.pageUrl);
    const reading = readDnnMeetings(walked);
    for (const path of reading.passedOver) {
      log("warn", `dnn-digital-assets[${config.jurisdiction}]: passed over "${path}", which no name or folder dates`);
    }
    const files = walked.reduce((n, w) => n + w.files.length, 0);
    log(
      "info",
      `dnn-digital-assets[${config.jurisdiction}]: set aside ${String(reading.notDocuments.length)} of ${String(files)} files as not documents`,
    );

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: reading.meetings,
      observation: summarizeSourceObservation(reading.meetings, meetingDate, null),
      dateOf: meetingDate,
      membersOf: (meeting) => [memberOf(meeting)],
      reread: () => false,
      prepare: async ({ sinceFloor, unseen }): Promise<PlatformResolution<DnnMeeting>> => {
        const heldKeys = new Set(sinceFloor.map((m) => m.key));
        const unseenKeys = new Set(unseen.map((m) => m.key));
        const isHeld = (m: DnnMeeting): boolean => heldKeys.has(m.key);
        const isUnseen = (m: DnnMeeting): boolean => unseenKeys.has(m.key);
        const urls = new Map<number, string>();
        const { meetings, joined } = await joinMisdatedMinutes(client, urls, reading.meetings, isUnseen, isHeld);

        const knownJoined = meetings.filter((m) => joined.has(m.key) && !isUnseen(m));
        const minutesDue = new Set<string>();
        if (knownJoined.length > 0) {
          const awaiting = await ctx.getPlatformKeysAwaitingMinutes(config.jurisdiction, config.bodySlug);
          for (const meeting of knownJoined) {
            if (awaiting.has(memberOf(meeting))) minutesDue.add(meeting.key);
          }
        }
        const due = meetings.filter((m) => isUnseen(m) || minutesDue.has(m.key));

        for (const meeting of due) {
          await resolveDocuments(client, urls, meeting);
        }
        return {
          entries: due,
          after: null,
          finish: null,
          supplemental: [],
          read: async (meeting): Promise<MeetingDraft> => {
            const resolved = await resolveDocuments(client, urls, meeting);
            const agenda = agendaOf(resolved);
            const minutes = resolved.find((r) => r.document.role === DnnDocumentRole.Minutes);
            const printed = agenda === undefined ? NO_PRINTED_AGENDA : await client.readAgenda(agenda.url);
            return {
              meeting: {
                jurisdiction: config.jurisdiction,
                bodySlug: config.bodySlug,
                platform: MeetingPlatform.DnnDigitalAssets,
                date: meeting.date,
                startTime: null,
                location: null,
                name: meeting.name,
                agendaUrl: agenda === undefined ? meeting.pageUrl : agenda.url,
                agendaExtractUrl: agenda === undefined ? null : agenda.url,
                minutesUrl: minutes === undefined ? null : minutes.url,
                videoUrl: null,
                platformKeys: [{ keyType: PlatformKeyType.DnnDigitalAssetsMeeting, keyValue: meeting.key }],
                agendaItems: printed.items,
                minutesText: null,
                unplacedDocuments: printed.unplaced,
                unservedDocuments: [],
                itemsDeferTo: null,
                distinctFrom: [],
                documentAccess: OPEN_DOWNLOAD_ACCESS,
                videoPassword: "",
                scheduled: false,
                scheduledLinks: null,
              },
              typeEvidence: {
                name: meeting.name,
                declared: meeting.kind === MeetingType.Regular ? null : meeting.kind,
                cancelled: false,
                printedNotice: printedMeetingEvidence(printed),
                comment: null,
                fileSuffix: null,
                bodyLabel: null,
                bodyName: null,
              },
              listedFiles: {
                kind: "read",
                files: resolved.map((r) => ({ kind: "raw", file: rawListedFile(r) })),
                omissions: [],
              },
              afterFinalize: null,
            };
          },
        };
      },
    };
  },
};

export const parseDnnDigitalAssetsStructural = buildPlatformParser(DNN_DIGITAL_ASSETS_ADAPTER);
