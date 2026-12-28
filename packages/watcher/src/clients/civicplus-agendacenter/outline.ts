import { requireString } from "@councilalerts/shared";
import { cleanText, loadHtml } from "../html-dom.js";

export const AGENDA_CENTER_OUTLINE_AGENDA_TITLE = "Agenda";

export interface AgendaCenterOutlineFile {

  readonly name: string;

  readonly url: string;
}

export interface AgendaCenterOutlineItem {

  readonly title: string;

  readonly files: readonly AgendaCenterOutlineFile[];
}

export function parseAgendaCenterOutline(html: string, pageUrl: string): readonly AgendaCenterOutlineItem[] {
  const $ = loadHtml(html);
  return Object.freeze(
    $("#divItems div.item")
      .toArray()
      .map((item): AgendaCenterOutlineItem => {
        const content = $(item).children("div.content");
        const files = content
          .children("div.documents")
          .find("a.file[href]")
          .toArray()
          .map((link) => ({
            name: cleanText($(link)),
            url: new URL(requireString($(link).attr("href"), "AgendaCenter outline file href"), pageUrl).toString(),
          }));
        return { title: cleanText(content.children("h1.title")), files: Object.freeze(files) };
      }),
  );
}

export interface AgendaCenterPublication {

  readonly agendaUrl: string;

  readonly items: readonly AgendaCenterOutlineItem[];
}

export function readAgendaCenterPublication(
  rowAgendaUrl: string,
  outline: readonly AgendaCenterOutlineItem[] | null,
): AgendaCenterPublication {
  const withFiles = (outline ?? []).filter((item) => item.files.length > 0);
  const container = withFiles.find((item) => item.title === AGENDA_CENTER_OUTLINE_AGENDA_TITLE);
  const agendaFile = container?.files.length === 1 ? container.files[0] : undefined;
  if (agendaFile === undefined) {
    return { agendaUrl: rowAgendaUrl, items: Object.freeze(withFiles) };
  }
  return { agendaUrl: agendaFile.url, items: Object.freeze(withFiles.filter((item) => item !== container)) };
}
