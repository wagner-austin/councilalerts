import type { CheerioAPI } from "cheerio";

import { closesItemRun } from "../../parsers/agenda-pdf/agenda-end.js";
import { loadHtml, cleanText } from "../html-dom.js";
import { requireMatchGroup, requireNumber, requireString } from "@councilalerts/shared";
import { cappedTitle } from "../printed-text.js";

export interface QuestysAgendaItem {
  readonly number: string;
  readonly title: string;
  readonly section: string | null;

  readonly documentsUrl: string | null;
}

const CLOSED_SESSION_HEADING = /CLOSED SESSION$/i;

const CLOSED_SESSION_END = /^(?:\d{1,2}:\d{2}\s*[AP]\.M\.|Reconvene\b)/i;

const ITEM_NUMBER = /^(\d+(?:-[A-Z0-9]+)?)\.\s+/;

const ITEM_BOOKMARK = /^AI(\d+)_(NAME|RBKM)$/;

interface BookmarkedParagraphs {
  readonly name: number | null;
  readonly rbkm: number | null;
}

const NOT_BOOKMARKED: BookmarkedParagraphs = Object.freeze({ name: null, rbkm: null });

const HEADING_END = /:(?=\s|$)/;

const DOCUMENTS_PAGE = /(\d+)\/Documents\.htm$/;

function documentsPagesOf($: CheerioAPI, agendaUrl: string): ReadonlyMap<string, string> {
  const pages = new Map<string, string>();
  for (const link of $("a[href$='/Documents.htm']").toArray()) {
    const href = requireString($(link).attr("href"), "Questys Documents.htm href");
    const id = DOCUMENTS_PAGE.exec(href);
    if (id !== null) {
      pages.set(requireMatchGroup(id, 1), new URL(href, agendaUrl).href);
    }
  }
  return pages;
}

export function questysDocumentsPages(html: string, agendaUrl: string): readonly string[] {
  return Object.freeze([...documentsPagesOf(loadHtml(html), agendaUrl).values()]);
}

function numberedAbove(
  texts: readonly string[],
  rbkm: number,
  itemsAt: ReadonlyMap<number, readonly string[]>,
): number | null {
  for (let index = rbkm - 1; index >= 0 && !itemsAt.has(index); index -= 1) {
    if (ITEM_NUMBER.test(requireString(texts[index], "Questys paragraph text"))) {
      return index;
    }
  }
  return null;
}

export function parseQuestysAgenda(
  html: string,
  agendaUrl: string,
): readonly QuestysAgendaItem[] {
  const $ = loadHtml(html);
  const documentsPages = documentsPagesOf($, agendaUrl);

  const paragraphs = $("p").toArray();
  const texts = paragraphs.map((paragraph) => cleanText($(paragraph)));

  const bookmarks = new Map<string, BookmarkedParagraphs>();
  paragraphs.forEach((paragraph, index) => {
    for (const anchor of $(paragraph).find("a[name^='AI']").toArray()) {
      const bookmark = ITEM_BOOKMARK.exec(requireString($(anchor).attr("name"), "Questys bookmark name"));
      if (bookmark !== null) {
        const id = requireMatchGroup(bookmark, 1);
        const found = bookmarks.get(id) ?? NOT_BOOKMARKED;
        const isName = requireMatchGroup(bookmark, 2) === "NAME";
        bookmarks.set(
          id,
          Object.freeze({
            name: isName ? (found.name ?? index) : found.name,
            rbkm: isName ? found.rbkm : (found.rbkm ?? index),
          }),
        );
      }
    }
  });

  const itemsAt = new Map<number, string[]>();
  const place = (at: number, id: string): void => {
    itemsAt.set(at, [...(itemsAt.get(at) ?? []), id]);
  };
  const unnamed: (readonly [string, number])[] = [];
  for (const [id, found] of bookmarks) {
    if (!documentsPages.has(id)) {
      continue;
    }

    const named = found.name !== null && requireString(texts[found.name], "Questys paragraph text") !== "" ? found.name : null;
    const at =
      found.rbkm !== null && ITEM_NUMBER.test(requireString(texts[found.rbkm], "Questys paragraph text"))
        ? found.rbkm
        : named;
    if (at === null) {
      unnamed.push([id, requireNumber(found.rbkm, "Questys _RBKM paragraph")]);
    } else {
      place(at, id);
    }
  }
  for (const [id, rbkm] of unnamed) {
    const at = numberedAbove(texts, rbkm, itemsAt);
    if (at !== null) {
      place(at, id);
    }
  }

  const items: QuestysAgendaItem[] = [];
  let section: string | null = null;

  let closedSession = false;
  for (const [index, paragraph] of paragraphs.entries()) {
    const text = requireString(texts[index], "Questys paragraph text");
    const ids = itemsAt.get(index);
    if (ids !== undefined) {
      const number = ITEM_NUMBER.exec(text);
      for (const id of ids) {
        items.push(
          Object.freeze({
            number: number === null ? "" : requireMatchGroup(number, 1),
            title: cappedTitle(number === null ? text : text.slice(number[0].length)),
            section,
            documentsUrl: requireString(documentsPages.get(id), "Questys Documents.htm href"),
          }),
        );
      }
      continue;
    }
    const bold = $(paragraph).find("b").length > 0 && text.length > 0;
    if (closedSession && !(bold && CLOSED_SESSION_END.test(text))) {
      const number = ITEM_NUMBER.exec(text);
      if (bold && number !== null) {
        items.push(
          Object.freeze({
            number: requireMatchGroup(number, 1),
            title: cappedTitle(text.slice(number[0].length)),
            section,
            documentsUrl: null,
          }),
        );
      }
      continue;
    }
    if (bold && closesItemRun(text)) {
      section = null;
      closedSession = false;
    } else if (bold) {
      const colon = HEADING_END.exec(text);
      section = cappedTitle(colon === null ? text : text.slice(0, colon.index));
      closedSession = CLOSED_SESSION_HEADING.test(section);
    }
  }
  return Object.freeze(items);
}
