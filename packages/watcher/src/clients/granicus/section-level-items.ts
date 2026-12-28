import type { CheerioAPI } from "cheerio";
import { isTag, type Element } from "domhandler";

import { agendaDocumentsOf } from "./dom-helpers.js";
import { UNSECTIONED_ITEM_TITLE } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { requireString } from "@councilalerts/shared";
import { cleanText } from "../html-dom.js";
import { cappedTitle } from "../printed-text.js";

export function isStrongOutsideCell($: CheerioAPI, strong: Element): boolean {
  return $(strong).closest("td").length === 0;
}

export function isStrongAloneInCell($: CheerioAPI, strong: Element): boolean {
  return $(strong).closest("td").siblings("td").length === 0;
}

function documentOfLink($: CheerioAPI, link: Element, baseUrl: string): ParsedAttachment | undefined {
  const href = requireString($(link).attr("href"), "section-level attachment anchor href");
  return agendaDocumentsOf([{ href, text: $(link).text().trim() }], baseUrl)[0];
}

function isInsideDocumentLink($: CheerioAPI, strong: Element, baseUrl: string): boolean {
  const link = $(strong).closest("a[href]").toArray().find(isTag);
  return link !== undefined && documentOfLink($, link, baseUrl) !== undefined;
}

export function collectSectionLevelItems(
  $: CheerioAPI,
  baseUrl: string,
  claimedItems: readonly ParsedAgendaItem[],
  isHeading: (strong: Element) => boolean,
): readonly ParsedAgendaItem[] {
  const claimedUrls = new Set<string>();
  for (const item of claimedItems) {
    for (const attachment of item.attachments) {
      claimedUrls.add(attachment.url);
    }
  }

  const byHeading = new Map<string | null, ParsedAttachment[]>();
  let heading: string | null = null;

  const markers = $("strong, a[href]").toArray();
  for (const marker of markers) {
    if (marker.name === "strong") {
      if (!isHeading(marker) || isInsideDocumentLink($, marker, baseUrl)) {
        continue;
      }
      const text = cleanText($(marker));
      if (text.length > 0) {
        heading = text;
      }
      continue;
    }
    const attachment = documentOfLink($, marker, baseUrl);
    if (attachment === undefined || claimedUrls.has(attachment.url)) {
      continue;
    }
    const bucket = byHeading.get(heading);
    if (bucket === undefined) {
      byHeading.set(heading, [attachment]);
      continue;
    }
    bucket.push(attachment);
  }

  const results: ParsedAgendaItem[] = [];
  for (const [sectionHeading, attachments] of byHeading) {

    const heading = cappedTitle(
      (sectionHeading ?? UNSECTIONED_ITEM_TITLE)
        .replace(/\s*\((?:ESTIMATED|APPROXIMATE)[^)]*\)\s*$/i, "")
        .trim(),
    );
    results.push(
      Object.freeze({
        number: heading,
        title: heading,
        section: sectionHeading,
        action: null,
        description: null,
        attachments: Object.freeze(attachments),
      }),
    );
  }
  return Object.freeze(results);
}
