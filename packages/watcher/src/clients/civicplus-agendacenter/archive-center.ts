import type { MinutesApprovalFile } from "@councilalerts/civic-sources";
import { extractIsoDates } from "@councilalerts/civic-sources";
import { loadHtml, cleanText } from "../html-dom.js";

export interface ArchiveCenterDocument {

  readonly documentId: number;

  readonly title: string;

  readonly date: string;
}

const DOCUMENT_HREF: RegExp = /^Archive\.aspx\?ADID=(\d+)$/;

const SPECIAL_ABBREVIATION: RegExp = /\bSP\b/g;

export function buildArchiveCenterModuleUrl(base: string, moduleId: number): string {
  return `${base}/Archive.aspx?AMID=${String(moduleId)}`;
}

export function buildArchiveCenterFileUrl(base: string, documentId: number): string {
  return `${base}/ArchiveCenter/ViewFile/Item/${String(documentId)}`;
}

export function parseArchiveCenterModule(html: string): readonly ArchiveCenterDocument[] {
  const $ = loadHtml(html);
  const documents: ArchiveCenterDocument[] = [];
  const seen = new Set<number>();
  $("a[href]").each((_index, element) => {
    const match = DOCUMENT_HREF.exec(String($(element).attr("href")));
    if (match === null) return;
    const documentId = Number(match[1]);
    if (seen.has(documentId)) return;
    seen.add(documentId);
    const title = cleanText($(element));
    const [date, ...others] = extractIsoDates(title);
    if (date === undefined || others.length > 0) {
      throw new Error(
        `ARCHIVE_CENTER_DOCUMENT_UNDATED: document ${String(documentId)} "${title}" names ` +
          `${date === undefined ? "no date" : "more than one date"}, so its meeting cannot be told`,
      );
    }
    documents.push(Object.freeze({ documentId, title, date }));
  });
  return Object.freeze(documents);
}

export function archiveCenterSessionTitle(title: string): string {
  return title.replace(SPECIAL_ABBREVIATION, "Special");
}

export function archiveCenterMinutesByDate(
  documents: readonly ArchiveCenterDocument[],
  fileUrl: (documentId: number) => string,
): ReadonlyMap<string, readonly [MinutesApprovalFile, ...MinutesApprovalFile[]]> {
  const out = new Map<string, [MinutesApprovalFile, ...MinutesApprovalFile[]]>();
  for (const document of documents) {
    const file: MinutesApprovalFile = {
      name: archiveCenterSessionTitle(document.title),
      url: fileUrl(document.documentId),
      holdsMinutes: true,
    };
    const files = out.get(document.date);
    if (files === undefined) out.set(document.date, [file]);
    else files.push(file);
  }
  return out;
}
