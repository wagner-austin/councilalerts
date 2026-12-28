import { STEALTH_USER_AGENT } from "@councilalerts/shared";
import { makeHeadersDownloadAccess } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";

import type {
  OnBaseAgendaItemDetail,
  OnBaseAgendaOutlineEntry,
} from "./agenda-item.js";
import { placeFromPacket, readPacketOutline } from "./agenda-packet.js";
import type { OnBaseClient } from "./client.js";

const ONBASE_DOWNLOAD_ACCESS = makeHeadersDownloadAccess({
  "User-Agent": STEALTH_USER_AGENT,
});

export function projectOnBaseDetailToAgendaItem(
  number: number,
  section: string | null,
  detail: OnBaseAgendaItemDetail,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): ParsedAgendaItem {
  const attachments: readonly ParsedAttachment[] = Object.freeze(
    detail.attachments.map((a) =>
      classifyFile({
        url: a.url,
        classificationUrl: a.url,
        title: a.title,
        pages: null,
        downloadAccess: ONBASE_DOWNLOAD_ACCESS,
      }),
    ),
  );
  return Object.freeze({
    number: String(number),
    title: detail.title,
    section,
    action: null,
    description: null,
    attachments,
  });
}

export function projectOnBaseOutlineEntryToAgendaItem(
  number: number,
  section: string | null,
  entry: OnBaseAgendaOutlineEntry,
): ParsedAgendaItem {
  return Object.freeze({
    number: String(number),
    title: entry.anchorText,
    section,
    action: null,
    description: null,
    attachments: Object.freeze([]),
  });
}

export async function resolveOnBaseAgendaItems(
  outline: readonly OnBaseAgendaOutlineEntry[],
  meetingId: number,
  onbaseClient: OnBaseClient,
  instanceCode: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): Promise<OnBaseAgendaResolution> {
  const items: ParsedAgendaItem[] = [];
  let currentSection: string | null = null;
  let itemOrdinal = 0;
  const unread = new Set<number>();
  const anchorless = new Set<number>();
  for (const entry of outline) {
    if (entry.isSection) {
      currentSection = entry.anchorText;
      continue;
    }
    const result =
      entry.itemId === null
        ? null
        : await onbaseClient.getAgendaItemDetail({
          meetingId,
          itemId: entry.itemId,
          isSection: false,
          instanceCode,
          doctype: 1,
        });
    itemOrdinal++;
    if (result !== null && result.kind === "detail") {
      items.push(projectOnBaseDetailToAgendaItem(itemOrdinal, currentSection, result.detail, classifyFile));
    } else {
      unread.add(items.length);
      if (entry.itemId === null) {
        anchorless.add(items.length);
      }
      items.push(projectOnBaseOutlineEntryToAgendaItem(itemOrdinal, currentSection, entry));
    }
  }
  if (unread.size === 0) {
    return Object.freeze({ items: Object.freeze(items), unplaced: Object.freeze([]) });
  }
  const listsAll = [...unread].every((index) => anchorless.has(index));
  const packet = await onbaseClient.getAgendaPacket({ meetingId, instanceCode });
  const placed =
    packet === null
      ? { items: Object.freeze(items), unplaced: null }
      : placeFromPacket(items, unread, await readPacketOutline(packet), ONBASE_DOWNLOAD_ACCESS);
  return Object.freeze({ items: placed.items, unplaced: placed.unplaced ?? (listsAll ? Object.freeze([]) : null) });
}

export interface OnBaseAgendaResolution {

  readonly items: readonly ParsedAgendaItem[];

  readonly unplaced: readonly string[] | null;
}
