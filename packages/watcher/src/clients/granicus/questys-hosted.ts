import { decodeHtmlBytes } from "../html-dom.js";
import { GOOGLE_VIEWER_PATH, googleViewerTarget } from "@councilalerts/civic-sources";
import { parseQuestysAgenda, questysDocumentsPages } from "../questys/agenda.js";
import { parseQuestysDocuments } from "../questys/documents.js";
import { requireOk } from "../require-ok.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import type { HttpClient, HttpResponse } from "@councilalerts/shared";

import { resolveAgendaFile } from "./agenda-file.js";
import { readAgendaPage } from "./agenda-walker.js";
import type { ResolvedAgenda } from "./resolved-agenda.js";
import { NO_UNPLACED_TITLES } from "./constants.js";
import { EMPTY_TEMPLATE_PATH, NO_AGENDA } from "./empty-agenda.js";

const QUESTYS_AGENDA_PATH = /\/questys_pub\/\d+\/Agenda_*\.html?$/;

const GENERATED_AGENDA_PATH = "/GeneratedAgendaViewer.php";

async function getPage(
  client: HttpClient,
  url: string,
  what: string,
): Promise<HttpResponse> {
  return requireOk(await client.get(url), `GRANICUS_QUESTYS_HTTP: ${what} fetch failed`, url);
}

export async function resolveQuestysHostedAgenda(
  client: HttpClient,
  granicusHost: string,
  agendaUrl: string | null,
): Promise<ResolvedAgenda> {
  if (agendaUrl === null) {
    return NO_AGENDA;
  }
  const landed = await getPage(client, agendaUrl, "AgendaViewer");
  const final = new URL(landed.url);
  if (final.pathname === EMPTY_TEMPLATE_PATH) {
    return NO_AGENDA;
  }
  if (final.pathname === GENERATED_AGENDA_PATH) {
    const page = readAgendaPage(decodeHtmlBytes(landed.bytes), granicusHost);
    return Object.freeze({
      items: page.items,
      extractableAgendaUrl: landed.url,
      documents: page.documents,
      unplacedTitles: NO_UNPLACED_TITLES,
      notice: null,
      sitting: page.sitting,
      presentation: false,
    });
  }
  if (final.pathname === GOOGLE_VIEWER_PATH) {
    const file = googleViewerTarget(final);
    if (file === null) {
      throw new Error(`GRANICUS_QUESTYS_UNRECOGNISED: ${agendaUrl} landed on a viewer with no url, ${landed.url}`);
    }

    const document = await getPage(client, file, "viewer document");
    return resolveAgendaFile(document.bytes, file, granicusHost);
  }
  if (!QUESTYS_AGENDA_PATH.test(final.pathname)) {
    throw new Error(`GRANICUS_QUESTYS_UNRECOGNISED: ${agendaUrl} landed on ${landed.url}`);
  }
  const publication = decodeHtmlBytes(landed.bytes);
  const read = new Map<string, readonly ParsedAttachment[]>();
  const readList = async (page: string): Promise<readonly ParsedAttachment[]> => {
    const known = read.get(page);
    if (known !== undefined) {
      return known;
    }
    const documents = await getPage(client, page, "Questys Documents.htm");
    const listed = parseQuestysDocuments(decodeHtmlBytes(documents.bytes), page);
    read.set(page, listed);
    return listed;
  };
  const items: ParsedAgendaItem[] = [];
  for (const item of parseQuestysAgenda(publication, landed.url)) {
    items.push(
      Object.freeze({
        number: item.number,
        title: item.title,
        section: item.section,
        action: null,
        description: null,
        attachments: item.documentsUrl === null ? Object.freeze([]) : await readList(item.documentsUrl),
      }),
    );
  }

  const documents: ParsedAttachment[] = [];
  for (const page of questysDocumentsPages(publication, landed.url)) {
    documents.push(...(await readList(page)));
  }
  return Object.freeze({
    items: Object.freeze(items),
    extractableAgendaUrl: landed.url,
    documents: Object.freeze(documents),
    unplacedTitles: NO_UNPLACED_TITLES,
    notice: null,
    sitting: null,
    presentation: false,
  });
}
