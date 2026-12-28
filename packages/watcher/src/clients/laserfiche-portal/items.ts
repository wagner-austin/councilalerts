import { isMeetingDocumentName } from "../meeting-document-url.js";
import { requireMatchGroup } from "@councilalerts/shared";

import type { LaserficheDocument } from "./client.js";

export interface LaserficheItem {

  readonly number: string;

  readonly title: string;

  readonly reports: readonly LaserficheDocument[];
}

export interface LaserficheItemReading {

  readonly items: readonly LaserficheItem[];

  readonly unnumbered: readonly LaserficheDocument[];

  readonly notDocuments: readonly LaserficheDocument[];
}

const DATE_SUFFIX = /\s*-\s*\d{1,2}\/\d{1,2}\/\d{4}(?:\s*\(\d+\))?\s*$/;

const EXTENSION_SUFFIX = /\.(?:pdf|docx?|docm|xlsx?|pptx?)$/i;

const REPORT_LEAD = /^\d{1,2}-\d{1,2}-\d{1,4}\s*-?\s*(?:[a-z]{2,5}\s+)?report\s+(?=\d)/i;

const LEADING_NUMBER = /^(?:item\s*#?\s*)?([a-z]{0,2})(\d{1,3})([a-z]?)(?:\s*[.,]\s*|\s*-(?!\d)\s*|\s+)(\S.*)$/i;

const COMPANION_TITLE = /\b(?:power\s*point|presentation|handouts?|addendum)(?:\s*\([^)]*\))?\s*$/i;

const ITEM_NUMBER = /\bitem\s*#?\s*()(\d{1,3})([a-z]?)\b/i;

const CODED_REPORT = /^\d{4}-\d{2}-\d{2}\s+[a-z]{2,5}\s+AR\s+()(\d{1,3})([a-z]?)(?:\s+\d{1,4}\s?[AP]M(?:\s+SP)?)?(?:\s*\(\d+\))?$/i;

interface ItemNumber {

  readonly number: string;

  readonly order: readonly [string, number, string];
}

function reportTitle(name: string): string {
  return name.replace(DATE_SUFFIX, "").trim().replace(EXTENSION_SUFFIX, "").trim().replace(REPORT_LEAD, "");
}

function itemNumber(match: RegExpExecArray): ItemNumber {
  const letter = requireMatchGroup(match, 1).toUpperCase();
  const digits = Number(requireMatchGroup(match, 2));
  const suffix = requireMatchGroup(match, 3).toUpperCase();
  return { number: `${letter}${String(digits)}${suffix}`, order: [letter, digits, suffix] };
}

function numbered(name: string): { readonly item: ItemNumber; readonly title: string } | null {
  const title = reportTitle(name);
  const coded = CODED_REPORT.exec(title);
  if (coded !== null) {
    const item = itemNumber(coded);
    return { item, title: `Agenda Report ${item.number}` };
  }
  const leading = LEADING_NUMBER.exec(title);
  if (leading !== null) {
    return { item: itemNumber(leading), title: requireMatchGroup(leading, 4).trim() };
  }
  const item = ITEM_NUMBER.exec(title);
  return item === null ? null : { item: itemNumber(item), title };
}

function compareItems(a: ItemNumber, b: ItemNumber): number {
  const [x, y] = [a.order, b.order];
  if (x[0] !== y[0]) {
    return x[0].localeCompare(y[0]);
  }
  return x[1] === y[1] ? x[2].localeCompare(y[2]) : x[1] - y[1];
}

export function reportOwnName(report: LaserficheDocument): string {
  return report.entry.name;
}

export function isNumberedReportName(name: string): boolean {
  return numbered(name) !== null;
}

export function readLaserficheItems(
  reports: readonly LaserficheDocument[],
  nameOf: (report: LaserficheDocument) => string,
): LaserficheItemReading {
  const byNumber = new Map<string, { item: ItemNumber; title: string; companion: boolean; reports: LaserficheDocument[] }>();
  const unnumbered: LaserficheDocument[] = [];
  const notDocuments: LaserficheDocument[] = [];
  for (const report of reports) {
    const entry = report.entry;
    if (entry.isElectronic && !isMeetingDocumentName(`${entry.name}.${entry.extension}`)) {
      notDocuments.push(report);
      continue;
    }
    const read = numbered(nameOf(report));
    if (read === null) {
      unnumbered.push(report);
      continue;
    }
    const companion = COMPANION_TITLE.test(read.title);
    const known = byNumber.get(read.item.number);
    if (known === undefined) {
      byNumber.set(read.item.number, { item: read.item, title: read.title, companion, reports: [report] });
      continue;
    }
    known.reports.push(report);
    if (known.companion && !companion) {
      known.title = read.title;
      known.companion = false;
    }
  }
  const items = [...byNumber.values()]
    .sort((a, b) => compareItems(a.item, b.item))
    .map((g): LaserficheItem => ({ number: g.item.number, title: g.title, reports: Object.freeze(g.reports) }));
  return {
    items: Object.freeze(items),
    unnumbered: Object.freeze(unnumbered),
    notDocuments: Object.freeze(notDocuments),
  };
}
