import { extractIsoDates } from "./minutes-file-dates.js";
import { requireIndex } from "@councilalerts/shared";
import type { MinutesContentPage } from "./minutes-content.js";

const FOOTER = /^[^\r\n]{1,180}\bMinutes,[ \t]*([a-z]+[ \t]+\d{1,2},?[ \t]+(?:19|20)\d{2})[ \t]*$/i;
const NUMBER = /^Page[ \t]+(\d+)[ \t]+of[ \t]+(\d+)$/i;
const INLINE_NUMBER = /(\d{4})[ \t]+(Page[ \t]+\d+[ \t]+of[ \t]+\d+)[ \t]*(?=\r?$)/gim;
const RECORDED_OPENING = /\bCALL\s+TO\s+ORDER:\s+(?:Mayor|Chair\w*)\s+[^\r\n]{1,80}\s+called\s+the\s+meeting\s+to\s+order\s+at\s+\d{1,2}:\s*\d{2}\s*[ap]\.?\s*m\.?/i;

export function minutesFooterDates(pages: readonly MinutesContentPage[]): readonly string[] {
  if (pages.length === 0 || !RECORDED_OPENING.test(requireIndex(pages, 0, "first minutes page").content)) return [];
  const dates = new Set<string>();
  for (const page of pages) {
    const tail = page.content.trim().replace(INLINE_NUMBER, "$1\n$2")
      .split(/\r?\n/).slice(-2).map(line => line.trim());
    const footer = tail.map(line => FOOTER.exec(line)).find(match => match !== null);
    const number = tail.map(line => NUMBER.exec(line)).find(match => match !== null);
    if (footer === undefined || number === undefined ||
        Number(requireIndex(number, 1, "footer page")) !== page.pageNumber ||
        Number(requireIndex(number, 2, "footer total")) !== pages.length) return [];
    const found = extractIsoDates(requireIndex(footer, 1, "footer date"));
    if (found.length !== 1) return [];
    dates.add(requireIndex(found, 0, "valid footer date"));
  }
  return [...dates];
}
