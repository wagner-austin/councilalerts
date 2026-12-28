import { agendaDocumentsOf, buildMetaViewerAttachment } from "./dom-helpers.js";
import { itemizeWordAgenda } from "../../parsers/word-agenda/itemize.js";
import { readsAsPresentation } from "../../parsers/agenda-pdf/presentation.js";
import { readWordDocument } from "../../parsers/word-agenda/document.js";
import { NO_UNPLACED_TITLES } from "./constants.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { isPdfBytes } from "@councilalerts/shared";

import { itemizePdfAgenda } from "./pdf-agenda.js";
import type { ResolvedAgenda } from "./resolved-agenda.js";

const SITTING_AGENDA_TITLE = /\bagenda$/i;

export function sittingAgendaOf(items: readonly ParsedAgendaItem[], host: string): ParsedAttachment | null {
  const [entry] = items;
  if (entry === undefined || items.length !== 1 || entry.number !== "") {
    return null;
  }
  const [document] = entry.attachments;
  if (document === undefined || entry.attachments.length !== 1) {
    return null;
  }
  return SITTING_AGENDA_TITLE.test(document.title) && new URL(document.url).origin === host ? document : null;
}

export async function resolveAgendaFile(bytes: Uint8Array, fileUrl: string, baseUrl: string): Promise<ResolvedAgenda> {
  if (isPdfBytes(bytes) && (await readsAsPresentation(bytes))) {

    return Object.freeze({
      items: Object.freeze([]),
      extractableAgendaUrl: fileUrl,
      documents: Object.freeze([]),
      unplacedTitles: NO_UNPLACED_TITLES,
      notice: null,
      sitting: null,
      presentation: true,
    });
  }
  if (isPdfBytes(bytes)) {
    const printed = await itemizePdfAgenda(bytes, baseUrl);
    return Object.freeze({
      items: printed.items,
      extractableAgendaUrl: fileUrl,
      documents: printed.documents,
      unplacedTitles: NO_UNPLACED_TITLES,
      notice: printed.notice,
      sitting: printed.sitting,
      presentation: false,
    });
  }
  const word = readWordDocument(bytes);
  if (word === null) {
    return Object.freeze({
      items: Object.freeze([]),
      extractableAgendaUrl: fileUrl,
      documents: null,
      unplacedTitles: NO_UNPLACED_TITLES,
      notice: null,
      sitting: null,
      presentation: false,
    });
  }
  const agenda = itemizeWordAgenda(word, (href, text) => buildMetaViewerAttachment(href, text, baseUrl));
  return Object.freeze({
    items: agenda.items,
    extractableAgendaUrl: fileUrl,
    documents:
      agenda.links === null ? null : agendaDocumentsOf(agenda.links.map((link) => ({ href: link.url, text: link.text })), baseUrl),
    unplacedTitles: NO_UNPLACED_TITLES,
    notice: agenda.notice,
    sitting: agenda.sitting,
    presentation: false,
  });
}
