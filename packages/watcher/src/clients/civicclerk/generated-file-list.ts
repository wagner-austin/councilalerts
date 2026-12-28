import { buildPageLines } from "../../parsers/agenda-pdf/lines.js";
import { openPdf, requireIndex } from "@councilalerts/shared";

const LIST_LINE = /^(?:\d+\.\s+\S.*|Documents:|\S.*\.[A-Za-z0-9]{2,5})$/;

const DOCUMENTS_LINE = "Documents:";

export async function isGeneratedFileList(bytes: Uint8Array): Promise<boolean> {
  const pdf = await openPdf(bytes);
  try {
    let listsDocuments = false;
    for (let page = 1; page <= pdf.pageCount; page += 1) {
      for (const line of buildPageLines(await pdf.readPage(page))) {
        if (!LIST_LINE.test(line.text)) {
          return false;
        }
        listsDocuments ||= line.text === DOCUMENTS_LINE;
      }
    }
    return listsDocuments;
  } finally {
    await pdf.close();
  }
}

const CATEGORY_LINE = /^\d+\.\s+\S/;

const AGENDA_CATEGORY = /\bagenda\b/i;

export async function linkedListAgenda(bytes: Uint8Array): Promise<string | null> {
  const pdf = await openPdf(bytes);
  try {
    const categories: string[] = [];
    const urls = new Set<string>();
    for (let page = 1; page <= pdf.pageCount; page += 1) {
      for (const line of buildPageLines(await pdf.readPage(page))) {
        if (line.links.length > 0) {
          line.links.forEach((url) => urls.add(url));
        } else if (CATEGORY_LINE.test(line.text)) {
          categories.push(line.text);
        } else {
          return null;
        }
      }
    }
    const linked = [...urls];
    return categories.length === 1 && AGENDA_CATEGORY.test(requireIndex(categories, 0, "the list's category")) && linked.length === 1
      ? requireIndex(linked, 0, "the list's link")
      : null;
  } finally {
    await pdf.close();
  }
}
