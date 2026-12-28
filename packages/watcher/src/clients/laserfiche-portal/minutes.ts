import { MeetingType } from "@councilalerts/civic-sources";
import { isMeetingDocumentName } from "../meeting-document-url.js";
import { requireIndex, requireMatchGroup, calendarIsoDate, fullYear, requireMonthNumber } from "@councilalerts/shared";
import type { LaserficheDocument } from "./client.js";
import type { LaserficheEntry } from "./listing.js";

const SLASH_DATE = /(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/;

const DASH_DATE = /(?<!\d)(\d{1,2})-(\d{1,2})-(\d{4})(?!\d)/;

const MONTH_DATE =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})(?!\d)/i;

const COMPACT_DATE = /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/;

const DOT_DATE = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?![\d.])/;

const ISO_DATE = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/;

const SPECIAL_NAME = /(?<![a-z])spec(?:ial)?(?![a-z])/i;

export interface LaserficheMinutesRecord {

  readonly date: string;

  readonly special: boolean;

  readonly document: LaserficheDocument;
}

export interface LaserficheMinutesIndex {

  readonly records: readonly LaserficheMinutesRecord[];

  readonly passedOver: readonly string[];

  readonly notDocuments: readonly string[];

  minutesFor(date: string, meetingType: MeetingType): LaserficheDocument | null;
}

export function readMeetingDateInName(name: string): string | null {
  const slash = SLASH_DATE.exec(name);
  if (slash !== null) {
    return calendarIsoDate(
      Number(requireMatchGroup(slash, 3)),
      Number(requireMatchGroup(slash, 1)),
      Number(requireMatchGroup(slash, 2)),
    );
  }
  const dash = DASH_DATE.exec(name);
  if (dash !== null) {
    return calendarIsoDate(
      Number(requireMatchGroup(dash, 3)),
      Number(requireMatchGroup(dash, 1)),
      Number(requireMatchGroup(dash, 2)),
    );
  }
  const month = MONTH_DATE.exec(name);
  if (month !== null) {
    return calendarIsoDate(
      Number(requireMatchGroup(month, 3)),
      requireMonthNumber(requireMatchGroup(month, 1)),
      Number(requireMatchGroup(month, 2)),
    );
  }
  const compact = COMPACT_DATE.exec(name);
  if (compact !== null) {
    return calendarIsoDate(
      Number(requireMatchGroup(compact, 1)),
      Number(requireMatchGroup(compact, 2)),
      Number(requireMatchGroup(compact, 3)),
    );
  }
  const dotted = DOT_DATE.exec(name);
  if (dotted !== null) {
    return calendarIsoDate(
      fullYear(requireMatchGroup(dotted, 3)),
      Number(requireMatchGroup(dotted, 1)),
      Number(requireMatchGroup(dotted, 2)),
    );
  }
  const iso = ISO_DATE.exec(name);
  if (iso !== null) {
    return calendarIsoDate(
      Number(requireMatchGroup(iso, 1)),
      Number(requireMatchGroup(iso, 2)),
      Number(requireMatchGroup(iso, 3)),
    );
  }
  return null;
}

export function isReadableDocument(entry: LaserficheEntry): boolean {
  return !entry.isElectronic || isMeetingDocumentName(`${entry.name}.${entry.extension}`);
}

export function readLaserficheMinutes(documents: readonly LaserficheDocument[]): LaserficheMinutesIndex {
  const records: LaserficheMinutesRecord[] = [];
  const passedOver: string[] = [];
  const notDocuments: string[] = [];
  for (const document of documents) {
    const path = [...document.folders, document.entry.name].join("/");
    if (!isReadableDocument(document.entry)) {
      notDocuments.push(path);
      continue;
    }
    const date = readMeetingDateInName(document.entry.name);
    if (date === null) {
      passedOver.push(path);
      continue;
    }
    records.push({ date, special: SPECIAL_NAME.test(document.entry.name), document });
  }
  const byDate = new Map<string, LaserficheMinutesRecord[]>();
  for (const record of records) {
    const held = byDate.get(record.date);
    if (held === undefined) {
      byDate.set(record.date, [record]);
    } else {
      held.push(record);
    }
  }
  return Object.freeze({
    records: Object.freeze(records),
    passedOver: Object.freeze(passedOver),
    notDocuments: Object.freeze(notDocuments),
    minutesFor(date: string, meetingType: MeetingType): LaserficheDocument | null {
      const candidates = byDate.get(date);
      if (candidates === undefined) {
        return null;
      }
      const special = meetingType === MeetingType.Special;
      const matching = candidates.find((c) => c.special === special);
      return (matching ?? requireIndex(candidates, 0, `minutes of ${date}`)).document;
    },
  });
}
