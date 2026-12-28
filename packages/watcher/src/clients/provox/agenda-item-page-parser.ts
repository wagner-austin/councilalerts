import type { CheerioAPI } from "cheerio";

import { loadHtml, cleanText } from "../html-dom.js";
import { requireString } from "@councilalerts/shared";

import { DEFAULT_ROLE_ARIA_LABEL } from "./constants.js";
import { extractFileRows } from "./meeting-detail-parser.js";
import type { ProvoxFile } from "./meeting-detail-parser.js";
import { normaliseUrl } from "./pure-helpers.js";

export interface ProvoxAgendaItemPage {

  readonly title: string;

  readonly number: string;

  readonly department: string;

  readonly documentUrl: string | null;

  readonly files: readonly ProvoxFile[];

  readonly unlinkedFiles: readonly string[];
}

function definitionOf($: CheerioAPI, label: string): string {
  const term = $("dl > dt")
    .toArray()
    .find((dt) => cleanText($(dt)) === label);
  return term === undefined ? "" : cleanText($(term).next("dd"));
}

export function parseAgendaItemPage(html: string): ProvoxAgendaItemPage {
  const $ = loadHtml(html);
  const heading = $("#content h3").first();
  if (heading.length === 0) {
    throw new Error("PROVOX_AGENDA_ITEM_MALFORMED: the page has no h3 title");
  }
  const document = $(`#content a[aria-label="${DEFAULT_ROLE_ARIA_LABEL}"]`).first();
  const rows = extractFileRows($, $("#content div.attachments").first());
  return Object.freeze({
    title: cleanText(heading),
    number: definitionOf($, "Number:"),
    department: definitionOf($, "Department:"),
    documentUrl:
      document.length === 0 ? null : normaliseUrl(requireString(document.attr("href"), "agenda item document href")),
    files: rows.files,
    unlinkedFiles: rows.unlinked,
  });
}
