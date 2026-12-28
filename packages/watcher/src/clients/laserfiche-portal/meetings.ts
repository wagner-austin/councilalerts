import { MeetingType, normalizeMeetingType } from "@councilalerts/civic-sources";
import { isReadableDocument, readMeetingDateInName } from "./minutes.js";
import { requireIndex, requireMatchGroup, calendarIsoDate } from "@councilalerts/shared";

import type { LaserficheDocument } from "./client.js";
import type { LaserficheEntry } from "./listing.js";

export enum LaserficheDocumentRole {
  Agenda = "agenda",
  Minutes = "minutes",
  Other = "other",
}

export interface LaserficheMeetingDocument {
  readonly role: LaserficheDocumentRole;
  readonly document: LaserficheDocument;
}

export interface LaserficheMeeting {

  readonly date: string;

  readonly key: string;

  readonly kind: MeetingType;

  readonly typeName: string;

  readonly fileSuffix: string | null;

  readonly name: string;

  readonly documents: readonly LaserficheMeetingDocument[];

  readonly reportFolderIds: readonly number[];
}

export interface LaserficheReportYear {
  readonly year: LaserficheEntry;
  readonly entries: readonly LaserficheEntry[];
}

export interface LaserficheReading {

  readonly meetings: readonly LaserficheMeeting[];

  readonly passedOver: readonly string[];

  readonly notDocuments: readonly string[];
}

const FOLDER_DATE = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

const ISO_FOLDER_DATE = /^(\d{4})-(\d{2})-(\d{2}) /;

const SITTING = /^\d{4}-\d{2}-\d{2}\b.*?\b(\d{1,4})\s?([AP]M)\b(\s+SP\b)?/i;

const MINUTES_NAME = /min(?:ute|tue)s|\bCC M\b/i;

const AGENDA_NAME = /agenda|^(?!.*\bnotice\b).*\bmeeting\s*$|\bCC A\b|^\d{4}-\d{2}-\d{2}\s+\d{1,4}\s?[AP]M\s+SP\b/i;

export function namesLaserficheAgenda(name: string): boolean {
  return !MINUTES_NAME.test(name) && AGENDA_NAME.test(name);
}

const ROLE_ORDER: readonly LaserficheDocumentRole[] = [
  LaserficheDocumentRole.Agenda,
  LaserficheDocumentRole.Minutes,
  LaserficheDocumentRole.Other,
];

export function calendarDateIn(name: string, pattern: RegExp): string | null {
  const match = pattern.exec(name);
  if (match === null) {
    return null;
  }
  return calendarIsoDate(
    Number(requireMatchGroup(match, 3)),
    Number(requireMatchGroup(match, 1)),
    Number(requireMatchGroup(match, 2)),
  );
}

function reportFolderDate(name: string): string | null {
  const whole = calendarDateIn(name, FOLDER_DATE);
  if (whole !== null) {
    return whole;
  }
  const iso = ISO_FOLDER_DATE.exec(name);
  return iso === null
    ? null
    : calendarDateIn(
      `${requireMatchGroup(iso, 2)}-${requireMatchGroup(iso, 3)}-${requireMatchGroup(iso, 1)}`,
      FOLDER_DATE,
    );
}

interface MeetingGroup {
  readonly date: string;
  readonly documents: LaserficheMeetingDocument[];
  readonly reportFolders: LaserficheEntry[];
}

function sittingKey(date: string, name: string): string {
  const sitting = SITTING.exec(name);
  return sitting === null
    ? date
    : `${date} ${requireMatchGroup(sitting, 1).replace(/^(\d{1,2})00$/, "$1")}${requireMatchGroup(sitting, 2).toUpperCase()}`;
}

export function readLaserficheMeetings(
  documents: readonly LaserficheDocument[],
  reportYears: readonly LaserficheReportYear[],
): LaserficheReading {
  const groups = new Map<string, MeetingGroup>();
  const group = (date: string, key: string): MeetingGroup => {
    const found = groups.get(key);
    if (found !== undefined) {
      return found;
    }
    const created: MeetingGroup = { date, documents: [], reportFolders: [] };
    groups.set(key, created);
    return created;
  };
  const passedOver: string[] = [];
  const notDocuments: string[] = [];
  for (const document of documents) {
    const path = [...document.folders, document.entry.name].join("/");
    const date = readMeetingDateInName(document.entry.name);
    if (!isReadableDocument(document.entry)) {
      notDocuments.push(path);
    } else if (date === null) {
      passedOver.push(path);
    } else {
      const role = MINUTES_NAME.test(document.entry.name)
        ? LaserficheDocumentRole.Minutes
        : namesLaserficheAgenda(document.entry.name) ? LaserficheDocumentRole.Agenda : LaserficheDocumentRole.Other;
      group(date, sittingKey(date, document.entry.name)).documents.push({ role, document });
    }
  }
  const unmatched: { readonly date: string; readonly key: string; readonly entry: LaserficheEntry }[] = [];
  for (const { year, entries } of reportYears) {
    for (const entry of entries) {
      const date = entry.isFolder ? reportFolderDate(entry.name) : null;
      if (date === null) {
        passedOver.push(`${year.name}/${entry.name}`);
        continue;
      }
      const key = sittingKey(date, entry.name);
      const found = groups.get(key);
      if (found === undefined) {
        unmatched.push({ date, key, entry });
      } else {
        found.reportFolders.push(entry);
      }
    }
  }

  for (const folder of unmatched) {
    const open = [...groups.values()].filter((g) => g.date === folder.date && g.reportFolders.length === 0);
    const only = unmatched.filter((u) => u.date === folder.date).length === 1 && open.length === 1 ? open[0] : undefined;
    (only ?? group(folder.date, folder.key)).reportFolders.push(folder.entry);
  }
  const meetings = [...groups]
    .map(([key, g]): LaserficheMeeting => {
      const ordered = ROLE_ORDER.flatMap((role) => g.documents.filter((d) => d.role === role));
      const first = ordered[0];
      const name = first === undefined
        ? requireIndex(g.reportFolders, 0, `meeting ${key}'s report folders`).name
        : first.document.entry.name;
      const fileSuffix = g.documents.some((d) => SITTING.exec(d.document.entry.name)?.[3] !== undefined)
        ? "SP"
        : null;
      const minutes = ordered.find((d) => d.role === LaserficheDocumentRole.Minutes);
      const byName = normalizeMeetingType({
        name,
        declared: null,
        cancelled: false,
        printedNotice: null,
        comment: null,
        fileSuffix: null,
        bodyLabel: null,
        bodyName: null,
      });
      const typeName = byName === MeetingType.Cancelled && minutes !== undefined ? minutes.document.entry.name : name;
      return {
        date: g.date,
        key,
        kind: normalizeMeetingType({
          name: typeName,
          declared: null,
          cancelled: false,
          printedNotice: null,
          comment: null,
          fileSuffix,
          bodyLabel: null,
          bodyName: null,
        }),
        typeName,
        fileSuffix,
        name,
        documents: Object.freeze(ordered),
        reportFolderIds: Object.freeze(g.reportFolders.map((f) => f.id)),
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
  return {
    meetings: Object.freeze(meetings),
    passedOver: Object.freeze(passedOver),
    notDocuments: Object.freeze(notDocuments),
  };
}
