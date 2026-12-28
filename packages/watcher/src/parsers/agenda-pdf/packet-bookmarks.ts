import { requireIndex } from "@councilalerts/shared";

import { splitBookmarkTitle } from "./packet-join.js";
import type { PlacedNode } from "./packet-shape.js";

export const LETTERED_ATTACHMENT = /^\s*[a-z]\.\s/;

export const ATTACHMENT_LABEL = /^\s*(?:attachment|exhibit)\s*:?\s*[a-z0-9]{1,3}\b/i;

export const ITEM_KEY = /^\s*\d{3,6}\s+:\s/;

const KEYED_BOOKMARK = /(?:^\s*|·\s*|Printout:\s*)\d{3,6}\s+:\s/;

const MINUTES_TITLE = /\b(?:minutes|mins)\b/i;

export function insideMinutes(nodes: readonly PlacedNode[]): ReadonlySet<number> {
  const inside = new Set<number>();
  const enclose = (node: PlacedNode): void => {
    for (const child of node.children) {
      inside.add(child);
      enclose(requireIndex(nodes, child, "packet outline"));
    }
  };
  nodes
    .filter((node) => MINUTES_TITLE.test(node.title) && splitBookmarkTitle(node.title).number === "")
    .forEach(enclose);
  return inside;
}

export function isNestedLetteredAttachment(node: PlacedNode): boolean {
  return node.depth > 0 && LETTERED_ATTACHMENT.test(node.title);
}

export function keysItems(bookmarks: readonly PlacedNode[]): boolean {
  return bookmarks.some((node) => KEYED_BOOKMARK.test(node.title));
}

export function wrapsItems(nodes: readonly PlacedNode[], node: PlacedNode): boolean {
  const children = node.children.map((child) => requireIndex(nodes, child, "packet outline"));
  return (
    children[0]?.pageNumber === node.pageNumber &&
    (AGENDA_PACKET_TITLE.test(node.title) ||
      children.every((child) => ITEM_KEY.test(child.title) || splitBookmarkTitle(child.title).number !== ""))
  );
}

const AGENDA_PACKET_TITLE = /\bagenda\s+packet\b/i;
