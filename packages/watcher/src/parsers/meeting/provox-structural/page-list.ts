import { meetingDocumentsItem, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment, PrintedMeetingEvidence } from "@councilalerts/civic-sources";
import type { ProvoxAgendaItemPage } from "../../../clients/provox/agenda-item-page-parser.js";
import type { MeetingDetailFields, ProvoxFile } from "../../../clients/provox/meeting-detail-parser.js";
import type { PlatformPolicy } from "../platform-adapter.js";

const PROVOX_MAIN_DOCUMENT_ROLE = "Staff Report";

export interface ReadItems {
  readonly items: readonly ParsedAgendaItem[];
  readonly unplaced: readonly string[] | null;
  readonly unserved: readonly string[];
  readonly printedDate: string | null;
  readonly printedNotice: PrintedMeetingEvidence | null;
}

export function cancelledItems(detail: MeetingDetailFields): ReadItems {
  return Object.freeze({
    items: Object.freeze([]),
    unplaced: null,
    unserved: detail.unlinkedMeetingFiles,
    printedDate: null,
    printedNotice: null,
  });
}

export function attachmentsOfAgendaItemPage(
  page: ProvoxAgendaItemPage,
  itemTitle: string,
  policy: PlatformPolicy,
): readonly ParsedAttachment[] {
  const report =
    page.documentUrl === null
      ? []
      : [
        Object.freeze({
          ...policy.attachment({
            url: page.documentUrl,
            classificationUrl: page.documentUrl,
            title: PROVOX_MAIN_DOCUMENT_ROLE,
            pages: null,
            downloadAccess: OPEN_DOWNLOAD_ACCESS,
          }),
          title: itemTitle,
        }),
      ];
  return Object.freeze([
    ...report,
    ...page.files.map((file) => meetingFileAttachment(file, policy)),
  ]);
}

export function listedByPage(
  items: readonly ParsedAgendaItem[],
  unlinked: readonly string[],
  detail: MeetingDetailFields,
  printedNotice: PrintedMeetingEvidence | null,
  policy: PlatformPolicy,
): ReadItems {
  const held = new Set(items.flatMap((item) => item.attachments.map((attachment) => attachment.url)));
  const meetingDocuments = detail.meetingFiles.filter((file) => !held.has(file.url));
  return {
    items: Object.freeze(
      meetingDocuments.length > 0
        ? [...items, meetingDocumentsItem(meetingDocuments.map((file) => meetingFileAttachment(file, policy)))]
        : [...items],
    ),
    unplaced: Object.freeze([]),
    unserved: Object.freeze([...unlinked, ...detail.unlinkedMeetingFiles]),
    printedDate: null,
    printedNotice,
  };
}

function meetingFileAttachment(file: ProvoxFile, policy: PlatformPolicy): ParsedAttachment {
  return policy.attachment({
    url: file.url,
    classificationUrl: file.url,
    title: file.name,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}
