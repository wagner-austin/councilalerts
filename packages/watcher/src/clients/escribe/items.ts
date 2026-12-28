import type { Cheerio, CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { requireMatchGroup } from "@councilalerts/shared";

import { attachmentsOf, FILE_LINKS } from "./attachments.js";
import { walkRichTextItems } from "./rich-text.js";
import { cleanText, loadHtml } from "../html-dom.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";

const LEADING_NUMBER = /^([0-9]{1,3}|[A-Z])\.\s+(\S.*)$/;

function ownTitle($: CheerioAPI, container: Element): string {
  const title = cleanText(
    $(container).children("div.AgendaItem").first().children(".AgendaItemTitleRow").find(".AgendaItemTitle").first(),
  );
  if (title === "") {
    throw new Error("ESCRIBE_AGENDA_MALFORMED: an AgendaItemContainer has no .AgendaItemTitle text");
  }
  return title;
}

function descriptionOf($: CheerioAPI, item: Cheerio<Element>): string | null {
  const row = item.children(".AgendaItemContentRow");
  const descriptions = row.find(".AgendaItemDescription").toArray().map((node) => cleanText($(node)));

  const motions = row
    .find(".AgendaItemMotion")
    .toArray()
    .map((motion) =>
      [cleanText($(motion).find(".MotionLabel").first()), cleanText($(motion).find(".MotionText").first())]
        .filter((text) => text !== "")
        .join(" "),
    );
  const parts = [...descriptions, ...motions].filter((text) => text !== "");
  return parts.length > 0 ? parts.join(" ") : null;
}

function walkItemLayout(
  $: CheerioAPI,
  base: string,
  classifyFile: PlatformPolicy["attachment"],
): readonly ParsedAgendaItem[] {
  return $("div.AgendaItems div.AgendaItemContainer")
    .toArray()
    .filter((container) => $(container).find("div.AgendaItemContainer").length === 0)
    .map((container): ParsedAgendaItem => {
      const item = $(container).children("div.AgendaItem").first();
      const counter = cleanText(item.children(".AgendaItemTitleRow").find(".AgendaItemCounter").first());
      const heading = ownTitle($, container);
      const numbered = LEADING_NUMBER.exec(heading);
      const [section] = $(container).parents("div.AgendaItemContainer").first().toArray();
      return {
        number: counter !== "" ? counter : numbered === null ? "" : `${requireMatchGroup(numbered, 1)}.`,
        title: counter === "" && numbered !== null ? requireMatchGroup(numbered, 2) : heading,
        section: section === undefined ? null : ownTitle($, section),
        action: null,
        description: descriptionOf($, item),
        attachments: attachmentsOf($, item.find(FILE_LINKS), base, classifyFile),
      };
    });
}

export function listEScribeDocuments(
  html: string,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAttachment[] {
  const $ = loadHtml(html);
  return Object.freeze(attachmentsOf($, $(FILE_LINKS), base, classifyFile));
}

export function walkEScribeAgendaItems(
  html: string,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAgendaItem[] {
  const $ = loadHtml(html);
  if ($("div.AgendaItems").length > 0) {
    return Object.freeze(walkItemLayout($, base, classifyFile));
  }
  const [root] = $("section.Agenda").toArray();
  if (root === undefined) {
    throw new Error("ESCRIBE_AGENDA_MALFORMED: the page has no section.Agenda");
  }
  return Object.freeze(walkRichTextItems($, root, base, classifyFile));
}
