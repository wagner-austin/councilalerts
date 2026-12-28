import { type PdfOutlineEntry, requireIndex } from "@councilalerts/shared";

import type { AgendaPdfItem } from "./itemize.js";
import { isProceduralEntry } from "./entries.js";
import { unplacedNodes } from "./packet-orphans.js";
import type { PacketOutlineDocuments } from "./packet-outline.js";
import { documentSpan, placeNodes } from "./packet-shape.js";
import type { PacketShape } from "./packet-shape.js";

const CLOSED_SESSION = /\bclosed session\b/i;

const CLOSED_SESSION_MATTER =
  /^[^a-z0-9]*(?:conference with (?:real property negotiators|legal counsel|labor negotiators)|liability claims|threat to public services or facilities|public employ(?:ee|ment)\b|case review\/planning|report involving trade secret)/i;

export function placeOnSoleItem(
  outline: readonly PdfOutlineEntry[],
  pageCount: number,
  coverPages: readonly number[],
  agendaPages: number,
  items: readonly AgendaPdfItem[],
  read: PacketOutlineDocuments,
): PacketOutlineDocuments {
  const open = items.flatMap((item, index) =>
    isProceduralEntry(item.title) || CLOSED_SESSION.test(item.section ?? "") || CLOSED_SESSION_MATTER.test(item.title)
      ? []
      : [index],
  );

  const numbered = open.filter((index) => requireIndex(items, index, "printed items").number !== "");
  const holders = numbered.length > 0 ? numbered : open;
  const holder = holders.length === 1 ? requireIndex(holders, 0, "the sole item") : null;
  if (
    holder === null ||
    [...read.documents.keys()].some((index) => index !== holder) ||
    read.sections.length > 0 ||
    read.unplaced.length === 0
  ) {
    return read;
  }
  const shape: PacketShape = { nodes: placeNodes(outline), pageCount, coverPages };
  const placed = read.documents.get(holder);
  const reports = [
    ...(placed?.reports ?? []),
    ...unplacedNodes(shape, agendaPages, read.unplaced).map((node) => documentSpan(shape, node.title, node.pageNumber, node.depth)),
  ].sort((a, b) => a.pages.first - b.pages.first);
  return Object.freeze({
    ...read,
    documents: new Map([[holder, Object.freeze({ reports: Object.freeze(reports), exhibits: placed?.exhibits ?? Object.freeze([]) })]]),
    unplaced: Object.freeze([]),
  });
}
