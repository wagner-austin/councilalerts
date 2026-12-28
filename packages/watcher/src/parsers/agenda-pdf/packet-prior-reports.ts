import { type PdfOutlineEntry, requireIndex, requireMatchGroup } from "@councilalerts/shared";
import { extractIsoDates } from "@councilalerts/civic-sources";

const AGENDA_DATE = /\bAgenda\s+Date\s*:?\s*([^]{1,40})/i;

const AGENDA_DATE_WINDOW = 600;

export function printedAgendaDate(text: string): string | null {
  const printed = AGENDA_DATE.exec(text.slice(0, AGENDA_DATE_WINDOW));
  if (printed === null) {
    return null;
  }
  const [date] = extractIsoDates(requireMatchGroup(printed, 1));
  return date ?? null;
}

export function outlineAgendaDates(outline: readonly PdfOutlineEntry[], pages: ReadonlyMap<number, string>): readonly (string | null)[] {
  return outline.map((entry) => {
    const text = entry.pageNumber === null ? undefined : pages.get(entry.pageNumber);
    return text === undefined ? null : printedAgendaDate(text);
  });
}

export function ownAgendaDate(dates: readonly (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const date of dates) {
    if (date !== null) {
      counts.set(date, (counts.get(date) ?? 0) + 1);
    }
  }
  const [first, second] = [...counts].sort(([, a], [, b]) => b - a);
  return first === undefined || (second !== undefined && second[1] === first[1]) ? null : first[0];
}

export function nestPriorReports(
  outline: readonly PdfOutlineEntry[],
  pages: ReadonlyMap<number, string>,
  free: readonly string[],
  own: string | null,
): readonly PdfOutlineEntry[] {
  const dates = outlineAgendaDates(outline, pages);
  const nested: PdfOutlineEntry[] = [];

  let background = false;
  for (const [index, entry] of outline.entries()) {
    const date = requireIndex(dates, index, "report agenda dates");
    const before = nested.at(-1);
    const prior = date === null ? background : date !== own;
    if (before !== undefined && own !== null && prior && free.includes(entry.title)) {
      nested[nested.length - 1] = Object.freeze({ ...before, children: Object.freeze([...before.children, entry]) });
      background = true;
    } else {
      nested.push(entry);
      background = false;
    }
  }
  return nested.length === outline.length ? outline : Object.freeze(nested);
}
