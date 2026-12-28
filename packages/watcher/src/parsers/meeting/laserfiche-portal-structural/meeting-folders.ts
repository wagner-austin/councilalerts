import { additionalDocumentsItems } from "../../additional-documents.js";
import { attachNumberedDocuments } from "../../agenda-pdf/printed-numbered.js";
import {
  LaserficheLayout,
  laserficheMeetingKeyType,
  laserficheRecordsDate,
  parseLaserfichePortalSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { NO_PRINTED_AGENDA, printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import { createRealLaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import {
  laserficheEntryPartsReader,
  withLaserficheEntryParts,
} from "../../../clients/laserfiche-portal/entry-parts.js";
import {
  LASERFICHE_AGENDA_PACKET_FOLDER,
  readLaserficheMeetingFolder,
  readLaserficheMeetingFolderName,
} from "../../../clients/laserfiche-portal/meeting-folders.js";
import type { LaserficheEntry } from "../../../clients/laserfiche-portal/listing.js";
import type { LaserficheMeetingFolderName } from "../../../clients/laserfiche-portal/meeting-folders.js";
import type { LaserficheMeetingFoldersConfig, ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { LaserficheDocument, LaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  realSleep,
} from "@councilalerts/shared";

import { walkMeetingPages } from "../recording-walk.js";
import type {
  ListedPlatformFile,
  MeetingDraft,
  PlatformAdapter,
  PlatformResolution,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";

import { documentAttachment, rawListedDocument } from "./attachment.js";

const log = createStructuredLogger("watcher");

const MEETING_KEY_TYPE = laserficheMeetingKeyType(LaserficheLayout.MeetingFolders);

export interface ListedMeetingFolder {
  readonly folder: LaserficheEntry;
  readonly name: LaserficheMeetingFolderName;
}

const YEAR_FOLDER_NAME = /^\d{4}$/;

async function listMeetingFolders(
  client: LaserfichePortalClient,
  config: LaserficheMeetingFoldersConfig,
  floor: string | null,
): Promise<readonly ListedMeetingFolder[]> {
  const listed: ListedMeetingFolder[] = [];
  for (const year of await client.listFolder(config.meetingsFolderId)) {
    if (!year.isFolder) {
      log("warn", `laserfiche-portal[${config.jurisdiction}]: passed over "${year.name}", a document beside the year folders`);
      continue;
    }
    if (floor !== null && YEAR_FOLDER_NAME.test(year.name) && year.name < floor.slice(0, 4)) {
      continue;
    }
    for (const entry of await client.listFolder(year.id)) {
      const name = entry.isFolder ? readLaserficheMeetingFolderName(entry.name) : null;
      if (name === null) {
        log("warn", `laserfiche-portal[${config.jurisdiction}]: passed over "${year.name}/${entry.name}", which no name dates`);
      } else {
        listed.push({ folder: entry, name });
      }
    }
  }
  return listed;
}

function listedDate(listed: ListedMeetingFolder): string {
  return listed.name.date;
}

function memberOf(listed: ListedMeetingFolder): string {
  return knownPlatformKeyMember(MEETING_KEY_TYPE, String(listed.folder.id));
}

async function folderRecording(client: LaserfichePortalClient, listed: ListedMeetingFolder): Promise<string | null> {
  const top = (await client.listFolder(listed.folder.id))
    .filter((entry) => !entry.isFolder)
    .map((entry) => ({ entry, folderId: listed.folder.id, folders: [] }));
  const recording = readLaserficheMeetingFolder({ folder: listed.folder, documents: top }, listed.name).recording;
  return recording === null ? null : await client.readRecording(recording.entry);
}

export const LASERFICHE_MEETING_FOLDERS_ADAPTER: PlatformAdapter<ListedMeetingFolder> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseLaserfichePortalSourceConfig(sourceConfig);
    if (config.layout !== LaserficheLayout.MeetingFolders) {
      throw new Error(`LASERFICHE_MEETING_FOLDERS_LAYOUT_REQUIRED: got ${config.layout}`);
    }
    const client = createRealLaserfichePortalClient(config.jurisdiction, config.baseUrl, config.repo, ctx.httpClient, ctx.wafFiles, realSleep);
    const listed = (await listMeetingFolders(client, config, ctx.archiveFloorDate)).filter((m) =>
      laserficheRecordsDate(config, m.name.date),
    );
    const walk = await walkMeetingPages(ctx, config.jurisdiction, config.bodySlug, listed, {
      dateOf: listedDate,
      memberOf,
      readPage: (m) => folderRecording(client, m),
      recordingOf: (recording) => recording,
    });
    const entryParts = laserficheEntryPartsReader(
      config.jurisdiction,
      ctx.httpClient,
      ctx.wafFiles,
      ctx.getWholeRenderRefusals,
    );

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: listed,
      observation: summarizeSourceObservation(listed, listedDate, walk.recordingOf),
      dateOf: listedDate,
      membersOf: (m) => [memberOf(m)],
      reread: (m) => walk.rereads(m),
      prepare: async ({ unseen }): Promise<PlatformResolution<ListedMeetingFolder>> => {
        const walkedByFolder = new Map<number, readonly LaserficheDocument[]>();
        const walkFolderOnce = async (folderId: number): Promise<readonly LaserficheDocument[]> => {
          const cached = walkedByFolder.get(folderId);
          if (cached !== undefined) return cached;
          const docs = await client.walkDocuments(folderId);
          walkedByFolder.set(folderId, docs);
          return docs;
        };
        for (const { folder } of unseen) {
          await walkFolderOnce(folder.id);
        }
        return {
          entries: unseen,
          after: null,
          finish: null,
          supplemental: [],
          read: async ({ folder, name }): Promise<MeetingDraft> => {
            const documents = await walkFolderOnce(folder.id);
            const meeting = readLaserficheMeetingFolder({ folder, documents }, name);
            if (meeting.agenda === null) {
              log("warn", `laserfiche-portal[${config.jurisdiction}]: "${folder.name}" holds no agenda in its ${LASERFICHE_AGENDA_PACKET_FOLDER} folder`);
            }
            if (meeting.notDocuments.length > 0) {
              log("info", `laserfiche-portal[${config.jurisdiction}]: set aside ${String(meeting.notDocuments.length)} records of "${folder.name}" as not documents`);
            }
            const printedFrom = meeting.agenda ?? (meeting.items.length > 0 ? null : meeting.minutes);
            const printed = printedFrom === null ? NO_PRINTED_AGENDA : await client.readAgenda(printedFrom.entry);
            const numbered: readonly ParsedAgendaItem[] = meeting.items.map((item) => ({
              number: item.number,
              title: item.title,
              section: null,
              action: null,
              description: null,
              attachments: item.reports.map((r) => documentAttachment(client.documentUrl(r.entry), r.entry.name, client.documentAccess, policy)),
            }));
            const furtherAttachments = meeting.further.map((d) =>
              documentAttachment(client.documentUrl(d.entry), d.entry.name, client.documentAccess, policy),
            );
            const items: readonly ParsedAgendaItem[] = [
              ...attachNumberedDocuments(printed.items, numbered),
              ...additionalDocumentsItems(furtherAttachments),
            ];
            const agendaUrl = meeting.agenda === null ? null : client.documentUrl(meeting.agenda.entry);
            const minutesUrl = meeting.minutes === null ? null : client.documentUrl(meeting.minutes.entry);
            const listedFiles: ListedPlatformFile[] = [
              ...(meeting.agenda === null ? [] : [rawListedDocument(client.documentUrl(meeting.agenda.entry), meeting.agenda.entry.name, client.documentAccess)]),
              ...(meeting.minutes === null ? [] : [rawListedDocument(client.documentUrl(meeting.minutes.entry), meeting.minutes.entry.name, client.documentAccess)]),
              ...numbered.flatMap((item): readonly ListedPlatformFile[] => item.attachments.map((file) => ({ kind: "parsed", file }))),
              ...furtherAttachments.map((file): ListedPlatformFile => ({ kind: "parsed", file })),
            ];
            return {
              meeting: {
                jurisdiction: config.jurisdiction,
                bodySlug: config.bodySlug,
                platform: MeetingPlatform.LaserfichePortal,
                date: meeting.date,
                startTime: null,
                location: null,
                name: meeting.name,
                agendaUrl: agendaUrl ?? client.folderUrl(meeting.folderId),
                agendaExtractUrl: agendaUrl,
                minutesUrl,
                videoUrl: meeting.recording === null ? null : await client.readRecording(meeting.recording.entry),
                platformKeys: [{ keyType: MEETING_KEY_TYPE, keyValue: String(meeting.folderId) }],
                agendaItems: items,
                minutesText: null,
                unplacedDocuments: printed.unplaced ?? Object.freeze([]),
                unservedDocuments: [],
                itemsDeferTo: config.itemsDeferTo,
                distinctFrom: [],
                documentAccess: client.documentAccess,
                videoPassword: "",
                scheduled: false,
                scheduledLinks: null,
              },
              typeEvidence: {
                name: meeting.name,
                declared: null,
                cancelled: false,
                printedNotice: printedMeetingEvidence(printed),
                comment: null,
                fileSuffix: null,
                bodyLabel: null,
                bodyName: null,
              },
              listedFiles: { kind: "read", files: listedFiles, omissions: [] },
              afterFinalize: (built) => withLaserficheEntryParts(built, entryParts),
            };
          },
        };
      },
    };
  },
};

export const parseLaserficheMeetingFolders = buildPlatformParser(LASERFICHE_MEETING_FOLDERS_ADAPTER);
