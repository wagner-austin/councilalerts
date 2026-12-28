import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import type { ProvoxClient } from "../../../clients/provox/types.js";
import { createStructuredLogger } from "@councilalerts/shared";
import type { MeetingDetailFields, ProvoxDetailItem } from "../../../clients/provox/meeting-detail-parser.js";
import type { MeetingListEntry } from "../../../clients/provox/meeting-list-walker.js";

import { printedMeetingEvidence } from "../../agenda-pdf/printed-notice.js";
import type { PlatformPolicy } from "../platform-adapter.js";
import { attachmentsOfAgendaItemPage, cancelledItems, listedByPage, type ReadItems } from "./page-list.js";

const log = createStructuredLogger("watcher");

export async function itemsOf(
  jurisdiction: string,
  entry: MeetingListEntry,
  detail: MeetingDetailFields,
  client: ProvoxClient,
  policy: PlatformPolicy,
): Promise<ReadItems> {
  if (detail.cancelled) {
    return cancelledItems(detail);
  }
  if (detail.itemsInPdfOnly) {
    if (detail.agendaUrl === null) {
      const minutes = detail.minutesUrl === null ? null : await client.readAgendaFile(detail.minutesUrl);
      return listedByPage(
        minutes === null ? [] : minutes.items,
        [],
        detail,
        minutes === null ? null : printedMeetingEvidence(minutes),
        policy,
      );
    }
    const printed = await client.readAgendaFile(detail.agendaUrl);
    return {
      items: printed.items,
      unplaced: printed.unplaced,
      unserved: detail.unlinkedMeetingFiles,
      printedDate: printed.date,
      printedNotice: printedMeetingEvidence(printed),
    };
  }
  const items: ParsedAgendaItem[] = [];
  const unlinked: string[] = [];
  for (const item of detail.agendaItems) {
    const read = await attachmentsOfItem(jurisdiction, entry, item, client, policy);
    unlinked.push(...read.unlinked);
    items.push(
      Object.freeze({
        number: item.number,
        title: item.title,
        section: item.section,
        action: item.action,
        description: item.description,
        attachments: read.attachments,
      }),
    );
  }
  return listedByPage(items, unlinked, detail, null, policy);
}

interface ItemAttachments {
  readonly attachments: readonly ParsedAttachment[];
  readonly unlinked: readonly string[];
}

async function attachmentsOfItem(
  jurisdiction: string,
  entry: MeetingListEntry,
  item: ProvoxDetailItem,
  client: ProvoxClient,
  policy: PlatformPolicy,
): Promise<ItemAttachments> {
  if (item.agendaItemId === null) {
    return { attachments: item.attachments, unlinked: [] };
  }
  const page = await client.fetchAgendaItem(item.agendaItemId);
  if (page.unlinkedFiles.length > 0) {
    log(
      "warn",
      `provox[${jurisdiction}]: meeting ${entry.meetingId} (${entry.date}) item ${item.number} ` +
        `page ${item.agendaItemId} lists ${String(page.unlinkedFiles.length)} attachment row(s) that link no file: ` +
        page.unlinkedFiles.map((name) => `"${name}"`).join(", "),
    );
  }
  return { attachments: attachmentsOfAgendaItemPage(page, item.title, policy), unlinked: page.unlinkedFiles };
}
