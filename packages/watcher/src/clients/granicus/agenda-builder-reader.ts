import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { buildMetaViewerAttachment } from "./dom-helpers.js";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { htmlToVisibleLines, requireMatchGroup, requireString } from "@councilalerts/shared";
import { cappedTitle } from "../printed-text.js";

export const AGENDA_BUILDER_MARKER_SELECTOR = "p.p-from-rte";

const TYPED_NUMBER_PATTERN = /^(\d+|[A-Z])[.)]\s+(.+)$/;

function numberAndBody(
  $: CheerioAPI,
  element: Element,
): { readonly number: string | null; readonly body: Element } {
  const spans = $(element).children("span").toArray();
  const [numberSpan, bodySpan] = spans;
  if (numberSpan === undefined || bodySpan === undefined) {
    return { number: null, body: element };
  }
  return { number: $(numberSpan).text().trim(), body: bodySpan };
}

function readItem(
  $: CheerioAPI,
  heading: Element,
  section: string | null,
  baseUrl: string,
): ParsedAgendaItem | null {
  const { number: spanNumber, body } = numberAndBody($, heading);
  const lines = htmlToVisibleLines($.html(body));
  const first = lines[0];
  if (first === undefined) {
    return null;
  }
  const typed = spanNumber === null ? TYPED_NUMBER_PATTERN.exec(first) : null;
  const number = spanNumber ?? (typed === null ? "" : requireMatchGroup(typed, 1));
  const title = cappedTitle(typed === null ? first : requireMatchGroup(typed, 2));
  const following = $(heading)
    .nextAll()
    .toArray()
    .flatMap((sibling) => htmlToVisibleLines($.html(sibling)));
  const rest = [...lines.slice(1), ...following].join(" ");
  const attachments = $(heading)
    .find("a[href^='http']")
    .toArray()
    .map((anchor) =>
      buildMetaViewerAttachment(
        requireString($(anchor).attr("href"), "agenda builder report href"),
        title,
        baseUrl,
      ),
    );
  return Object.freeze({
    number,
    title,
    section,
    action: null,
    description: rest.length > 0 ? rest : null,
    attachments: Object.freeze(attachments),
  });
}

export function extractItemsBuilderFormat(
  $: CheerioAPI,
  baseUrl: string,
): readonly ParsedAgendaItem[] {
  const items: ParsedAgendaItem[] = [];
  let section: string | null = null;
  for (const heading of $("h2, h3").toArray()) {
    if (heading.name === "h2") {
      const name = htmlToVisibleLines($.html(numberAndBody($, heading).body))[0];
      section = name === undefined ? null : cappedTitle(name);
      continue;
    }
    const item = readItem($, heading, section, baseUrl);
    if (item !== null) {
      items.push(item);
    }
  }
  return Object.freeze(items);
}
