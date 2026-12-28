import {
  archiveCenterMinutesByDate,
  archiveCenterSessionTitle,
} from "../../../clients/civicplus-agendacenter/archive-center.js";
import { createRealCivicPlusAgendaCenterClient } from "../../../clients/civicplus-agendacenter/client.js";
import {
  minutesUrlForSession,
  OPEN_DOWNLOAD_ACCESS,
  parseCivicPlusArchiveCenterSourceConfig,
  summarizeSourceObservation,
} from "@councilalerts/civic-sources";
import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import type { ArchiveCenterDocument } from "../../../clients/civicplus-agendacenter/archive-center.js";
import type { CivicPlusAgendaCenterClient } from "../../../clients/civicplus-agendacenter/client.js";
import type { MinutesApprovalFile } from "@councilalerts/civic-sources";
import {
  createStructuredLogger,
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
} from "@councilalerts/shared";
import type {
  ListedPlatformFile,
  MeetingDraft,
  MeetingTypeEvidence,
  PlatformAdapter,
  PlatformResolution,
  RawPlatformFile,
} from "../platform-adapter.js";
import { buildPlatformParser } from "../platform-runner.js";
import { meetingDocumentsItem } from "./documents-item.js";

const log = createStructuredLogger("watcher");

async function documentsOf(
  client: CivicPlusAgendaCenterClient,
  moduleIds: readonly number[],
): Promise<readonly ArchiveCenterDocument[]> {
  const documents: ArchiveCenterDocument[] = [];
  for (const moduleId of moduleIds) {
    documents.push(...(await client.fetchArchiveModule(moduleId)));
  }
  return documents;
}

function rawListedFile(url: string, title: string): ListedPlatformFile {
  const file: RawPlatformFile = {
    url,
    classificationUrl: url,
    title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
  return { kind: "raw", file };
}

export const CIVICPLUS_ARCHIVE_CENTER_ADAPTER: PlatformAdapter<ArchiveCenterDocument> = {
  async open(sourceConfig, ctx, policy) {
    const config = parseCivicPlusArchiveCenterSourceConfig(sourceConfig);
    const client = createRealCivicPlusAgendaCenterClient(config.baseUrl, config.jurisdiction, ctx.httpClient);
    const agendas = await documentsOf(client, config.agendaModuleIds);

    return {
      jurisdiction: config.jurisdiction,
      bodySlug: config.bodySlug,
      entries: agendas,
      observation: summarizeSourceObservation(agendas, (document) => document.date, null),
      dateOf: (document) => document.date,
      membersOf: (document) => [
        knownPlatformKeyMember(PlatformKeyType.CivicplusArchiveDocumentId, String(document.documentId)),
      ],
      reread: () => false,
      prepare: async ({ unseen }): Promise<PlatformResolution<ArchiveCenterDocument>> => {
        log(
          "info",
          `[civicplus-archive-center] ${config.jurisdiction}/${config.bodySlug}: ${String(agendas.length)} agendas listed, ` +
            `${String(unseen.length)} emitted`,
        );
        const minutesByDate: ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]> =
          unseen.length === 0
            ? new Map()
            : archiveCenterMinutesByDate(
              await documentsOf(client, config.minutesModuleIds),
              (documentId) => client.archiveFileUrl(documentId),
            );
        return {
          entries: unseen,
          after: null,
          finish: null,
          supplemental: [],
          read: async (document): Promise<MeetingDraft> => {
            const agendaUrl = client.archiveFileUrl(document.documentId);
            const printed = await client.readAgenda(agendaUrl);
            const typeEvidence: MeetingTypeEvidence = {
              name: archiveCenterSessionTitle(document.title),
              declared: null,
              cancelled: false,
              printedNotice: printedMeetingEvidence(printed),
              comment: null,
              fileSuffix: null,
              bodyLabel: null,
              bodyName: null,
            };
            const minutesUrl = minutesUrlForSession(minutesByDate, document.date, policy.meetingType(typeEvidence));
            const listedFiles: ListedPlatformFile[] = [
              rawListedFile(agendaUrl, document.title),
              ...(minutesUrl === null ? [] : [rawListedFile(minutesUrl, "Minutes")]),
            ];
            return {
              meeting: {
                jurisdiction: config.jurisdiction,
                bodySlug: config.bodySlug,
                platform: MeetingPlatform.Civicplus,
                date: document.date,
                startTime: null,
                location: null,
                name: document.title,
                agendaUrl,
                agendaExtractUrl: agendaUrl,
                minutesUrl,
                videoUrl: null,
                platformKeys: [{ keyType: PlatformKeyType.CivicplusArchiveDocumentId, keyValue: String(document.documentId) }],
                agendaItems: [...printed.items, meetingDocumentsItem(agendaUrl, document.title, policy)],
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
              typeEvidence,
              listedFiles: { kind: "read", files: listedFiles, omissions: [] },
              afterFinalize: null,
            };
          },
        };
      },
    };
  },
};

export const parseCivicPlusArchiveCenterStructural = buildPlatformParser(CIVICPLUS_ARCHIVE_CENTER_ADAPTER);
