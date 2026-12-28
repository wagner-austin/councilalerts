import { decodeHtmlEntities } from "@councilalerts/shared";

import type { OnBaseDocumentType } from "./download.js";
import type { PlacedOutlineEntry } from "./unanchored-items.js";
import { unanchoredOutlineEntries } from "./unanchored-items.js";
import { collapseWhitespace } from "../printed-text.js";

export interface OnBaseAgendaOutlineEntry {

  readonly itemId: number | null;

  readonly isSection: boolean;

  readonly anchorText: string;
}

export interface OnBaseAgendaItemAttachment {

  readonly title: string;

  readonly url: string;

  readonly documentType: OnBaseDocumentType;
}

export interface OnBaseAgendaItemDetail {

  readonly itemId: number;

  readonly title: string;

  readonly attachments: readonly OnBaseAgendaItemAttachment[];
}

export interface OnBaseAgendaItemDetailFound {
  readonly kind: "detail";
  readonly detail: OnBaseAgendaItemDetail;
}

export interface OnBaseAgendaItemDetailNotFound {
  readonly kind: "not_found";
  readonly itemId: number;
}

export interface OnBaseGetAgendaItemDetailParams {

  readonly meetingId: number;

  readonly itemId: number;

  readonly isSection: boolean;

  readonly instanceCode: string;

  readonly doctype: OnBaseDocumentType;
}

const OUTLINE_ANCHOR_PATTERN =
  /<a\b[^>]*?href\s*=\s*["']javascript:loadAgendaItem\((\d+),\s*(true|false)\)[^>]*?>([\s\S]*?)<\/a>/gi;

function _stripHtmlAndCollapse(fragment: string): string {
  const text = fragment
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    );
  return collapseWhitespace(text);
}

export function parseOnBaseOutlineHtml(
  html: string,
): readonly OnBaseAgendaOutlineEntry[] {
  const entries: PlacedOutlineEntry[] = [];
  const re = new RegExp(
    OUTLINE_ANCHOR_PATTERN.source,
    OUTLINE_ANCHOR_PATTERN.flags,
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const itemIdStr = String(m[1]);
    const isSectionStr = String(m[2]);
    const anchorBody = String(m[3]);
    entries.push({
      offset: m.index,
      entry: Object.freeze({
        itemId: Number.parseInt(itemIdStr, 10),
        isSection: isSectionStr === "true",
        anchorText: _stripHtmlAndCollapse(anchorBody),
      }),
    });
  }
  const placed = [...entries, ...unanchoredOutlineEntries(html, _stripHtmlAndCollapse)];
  return Object.freeze(placed.sort((a, b) => a.offset - b.offset).map(({ entry }) => Object.freeze(entry)));
}

const SUPPORTING_DOCS_HEADER_PATTERN =
  /<h2[^>]*class="[^"]*item-view-header[^"]*"[^>]*>\s*Supporting Documents\s*<\/h2>/i;

const ITEM_TITLE_PATTERN =
  /<span[^>]*class="[^"]*item-view-title-text[^"]*"[^>]*>([\s\S]*?)<\/span>/i;

const ITEM_NOT_FOUND_PATTERN =
  /^\s*Item not found\s*<div[^>]*class="[^"]*backToMeetingContent[^"]*"/i;

const ATTACHMENT_ANCHOR_PATTERN =
  /<a\b[^>]*?href\s*=\s*["']([^"']*?DownloadFile\/[^"']*?isAttachment=True[^"']*)["'][^>]*?>([\s\S]*?)<\/a>/gi;

function _extractDocumentTypeFromUrl(
  url: string,
  context: string,
): OnBaseDocumentType {
  const m = /[?&]documentType=(\d+)/.exec(url);
  if (m === null) {
    throw new Error(
      `OnBase ${context}: attachment URL missing documentType= param: ${url}`,
    );
  }
  const value = Number.parseInt(String(m[1]), 10);
  if (value !== 1 && value !== 2) {
    throw new Error(
      `OnBase ${context}: attachment URL documentType=${String(value)} is outside the known set {1,2}: ${url}`,
    );
  }
  return value;
}

function _resolveAttachmentUrl(href: string, baseUrl: string): string {
  const resolved = new URL(href, baseUrl).toString();

  return resolved.replace(
    "/Documents/DownloadFile/",
    "/Documents/DownloadFileBytes/",
  );
}

export function parseOnBaseItemDetailHtml(
  html: string,
  baseUrl: string,
  instanceCode: string,
  itemId: number,
  doctype: OnBaseDocumentType,
): OnBaseAgendaItemDetailFound | OnBaseAgendaItemDetailNotFound {
  const titleMatch = ITEM_TITLE_PATTERN.exec(html);
  if (titleMatch === null) {

    if (ITEM_NOT_FOUND_PATTERN.test(html)) {
      return Object.freeze({ kind: "not_found" as const, itemId });
    }
    throw new Error(
      `OnBase ViewMeetingAgendaItem (instanceCode=${instanceCode} itemId=${String(itemId)}): missing <span class="item-view-title-text"> (server contract drift)`,
    );
  }
  const title = _stripHtmlAndCollapse(String(titleMatch[1]));

  const supportingDocsMatch = SUPPORTING_DOCS_HEADER_PATTERN.exec(html);
  if (supportingDocsMatch === null) {
    return Object.freeze({
      kind: "detail" as const,
      detail: Object.freeze({
        itemId,
        title,
        attachments: Object.freeze([]),
      }),
    });
  }
  const scopedHtml = html.slice(
    supportingDocsMatch.index + supportingDocsMatch[0].length,
  );

  const attachments: OnBaseAgendaItemAttachment[] = [];
  const re = new RegExp(
    ATTACHMENT_ANCHOR_PATTERN.source,
    ATTACHMENT_ANCHOR_PATTERN.flags,
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(scopedHtml)) !== null) {

    const href = decodeHtmlEntities(String(m[1])).trim();
    const anchorBody = String(m[2]);
    const url = _resolveAttachmentUrl(href, baseUrl);
    const attachmentTitle = _stripHtmlAndCollapse(anchorBody);
    const documentType = _extractDocumentTypeFromUrl(
      url,
      `ViewMeetingAgendaItem (instanceCode=${instanceCode} itemId=${String(itemId)})`,
    );
    attachments.push(
      Object.freeze({
        title: attachmentTitle.length > 0 ? attachmentTitle : title,
        url,
        documentType,
      }),
    );
  }

  void doctype;
  return Object.freeze({
    kind: "detail" as const,
    detail: Object.freeze({
      itemId,
      title,
      attachments: Object.freeze(attachments),
    }),
  });
}
