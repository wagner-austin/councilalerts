import type { Cheerio, CheerioAPI } from "cheerio";
import { hasChildren, isTag, isText } from "domhandler";
import type { AnyNode, Element, Text } from "domhandler";

import { closesItemRun } from "../../parsers/agenda-pdf/agenda-end.js";
import { UNSECTIONED_ITEM_TITLE } from "@councilalerts/civic-sources";
import { cleanText, loadHtml } from "../html-dom.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { htmlToVisibleLines, removeZeroWidthSpaces } from "@councilalerts/shared";

import { DOWNLOAD_LINKS, itemAttachments, linkAttachment, SECTION_LINKS } from "./downloads.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import { foldIndentedItems, itemIndent } from "./indented-items.js";
import type { IndentedItem } from "./indented-items.js";
import { searchTextLines } from "./search.js";
import { collapseWhitespace } from "../printed-text.js";

const ITEMS = "div.meeting-item, table.item-table-fromdocx[data-itemid]";

function requireInnerHtml(node: Cheerio<Element>, what: string): string {
  const html = node.first().html();
  if (html === null) {
    throw new Error(`PRIMEGOV_AGENDA_MALFORMED: ${what} is missing`);
  }
  return html;
}

function sectionTitle($: CheerioAPI, node: Element): string | null {
  const docx = $(node).parents("table.item-table-fromdocx[data-sectionid]").first();
  if (docx.length > 0) {
    return docxSectionTitle($, docx);
  }
  const section = $(node).parents("div[data-sectionid]").first();
  if (section.length === 0) {
    return null;
  }
  const heading = section.find("tr").first().clone();
  heading.find("div.meeting-item, h3, .item_contents").remove();
  const html = heading.html();
  if (html === null) {
    return null;
  }
  const bold = leadingBoldText($, heading);
  const [first] = bold === null ? htmlToVisibleLines(html) : [bold];
  return first === undefined || closesItemRun(first) ? null : first;
}

function docxSectionTitle($: CheerioAPI, section: Cheerio<Element>): string | null {
  const title = section
    .find("tr")
    .first()
    .children("td")
    .not(".attachmentCell, .optionalButtonsCell")
    .toArray()
    .map((cell) => cleanText($(cell)))
    .filter((text) => text.length > 0)
    .join(" ");
  return title.length === 0 ? null : title;
}

function leadingBoldText($: CheerioAPI, heading: Cheerio<Element>): string | null {
  const parts: string[] = [];
  for (const node of textAndBreaksOf(heading.toArray())) {
    if (node === LINE_END) {
      if (parts.length > 0) {
        break;
      }
      continue;
    }
    if (node.data.trim() === "") {
      continue;
    }
    if ($(node).parents("strong, b").length === 0) {
      break;
    }
    parts.push(node.data);
  }
  const title = collapseWhitespace(removeZeroWidthSpaces(parts.join(" "))).replace(/[\s–—:-]+$/, "");
  return title.length === 0 ? null : title;
}

const LINE_END = "line-end";

function textAndBreaksOf(nodes: readonly AnyNode[]): readonly (Text | typeof LINE_END)[] {
  return nodes.flatMap((node): readonly (Text | typeof LINE_END)[] => {
    if (isText(node)) {
      return [node];
    }
    if (isTag(node) && node.name === "br") {
      return [LINE_END];
    }
    return hasChildren(node) ? textAndBreaksOf(node.children) : [];
  });
}

function numberCell($: CheerioAPI, item: Element): Cheerio<Element> {
  if (item.name !== "table") {
    return $(item).find(".number-cell").first();
  }
  return $(item).find("tr").first().children("td").not(".attachmentCell, .agenda-item").first();
}

function itemLines($: CheerioAPI, item: Element, itemId: string): readonly string[] {

  const text = $(item).find(".agenda-item").first().clone();
  text.find(".item_contents").remove();
  const own = htmlToVisibleLines(requireInnerHtml(text, `item ${itemId}'s .agenda-item`));
  if (own.length > 0) {
    return own;
  }
  const heading = $(item).prev("h3").html();
  return heading === null ? [] : htmlToVisibleLines(heading);
}

export interface PrimeGovAgendaPage {

  readonly items: readonly ParsedAgendaItem[];

  readonly documents: readonly ParsedAttachment[];
}

function sectionLevelItems(
  $: CheerioAPI,
  base: string,
  held: ReadonlySet<string>,
  classifyFile: PlatformPolicy["attachment"],
): readonly ParsedAgendaItem[] {
  const bySection = new Map<string | null, ParsedAttachment[]>();
  for (const link of $(SECTION_LINKS).toArray().filter(isTag)) {
    const attachment = linkAttachment($, link, base, classifyFile);
    if (held.has(attachment.url)) {
      continue;
    }
    const section = sectionTitle($, link);
    bySection.set(section, [...(bySection.get(section) ?? []), attachment]);
  }
  return [...bySection].map(([section, attachments]) => {
    const title = section ?? UNSECTIONED_ITEM_TITLE;
    return Object.freeze({
      number: title,
      title,
      section,
      action: null,
      description: null,
      attachments: Object.freeze(attachments),
    });
  });
}

function itemIdOf($: CheerioAPI, item: Element): number {
  const raw = $(item).attr("data-itemid");
  if (raw === undefined || !/^\d+$/.test(raw)) {
    throw new Error(`PRIMEGOV_AGENDA_MALFORMED: an item carries no numeric data-itemid (${String(raw)})`);
  }
  return Number(raw);
}

export function untitledPrimeGovPageItemIds(html: string): readonly number[] {
  const $ = loadHtml(html);
  return Object.freeze(
    $(ITEMS)
      .toArray()
      .filter((item) => itemLines($, item, $(item).attr("data-itemid") ?? "(no data-itemid)").length === 0)
      .map((item) => itemIdOf($, item)),
  );
}

export function readPrimeGovAgendaPage(
  html: string,
  base: string,
  otherBodyNames: readonly string[],
  searchedTitles: ReadonlyMap<number, string>,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): PrimeGovAgendaPage {
  const $ = loadHtml(html);
  const items = foldIndentedItems(
    $(ITEMS)
      .toArray()
      .map((item): IndentedItem => {
        const itemId = $(item).attr("data-itemid") ?? "(no data-itemid)";
        const printed = itemLines($, item, itemId);
        const [title, ...rest] =
          printed.length > 0 ? printed : searchTextLines(searchedTitles.get(itemIdOf($, item)) ?? "");
        return {
          item: {
            number: cleanText(numberCell($, item)),
            title: title ?? "",
            section: sectionTitle($, item),
            action: null,
            description: rest.length > 0 ? rest.join(" ") : null,
            attachments: itemAttachments($, item, base, classifyFile),
          },
          indent: itemIndent($(item).attr("style")),
        };
      }),
    otherBodyNames,
  );
  const held = new Set(items.flatMap((item) => item.attachments.map((attachment) => attachment.url)));
  const documents = new Map<string, ParsedAttachment>();
  for (const link of $(DOWNLOAD_LINKS).toArray().filter(isTag)) {
    const attachment = linkAttachment($, link, base, classifyFile);
    if (!documents.has(attachment.url)) {
      documents.set(attachment.url, attachment);
    }
  }
  return Object.freeze({
    items: Object.freeze([...items, ...sectionLevelItems($, base, held, classifyFile)]),
    documents: Object.freeze([...documents.values()]),
  });
}
