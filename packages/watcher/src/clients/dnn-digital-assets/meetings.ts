import { MeetingType, normalizeMeetingType } from "@councilalerts/civic-sources";
import { isMeetingDocumentName } from "../meeting-document-url.js";
import { requireIndex, requireMatchGroup, calendarIsoDate, fullYear } from "@councilalerts/shared";

import type { DnnFile, DnnPageFiles } from "./client.js";
import type { DnnModulePage } from "./page.js";

export enum DnnDocumentRole {
  Agenda = "agenda",
  Minutes = "minutes",
  Other = "other",
}

export interface DnnDocument {

  readonly role: DnnDocumentRole;

  readonly fileId: number;

  readonly title: string;

  readonly page: DnnModulePage;
}

export interface DnnMeeting {

  readonly key: string;

  readonly date: string;

  readonly kind: MeetingType;

  readonly name: string;

  readonly documents: readonly DnnDocument[];

  readonly pageUrl: string;
}

export interface DnnReading {

  readonly meetings: readonly DnnMeeting[];

  readonly passedOver: readonly string[];

  readonly notDocuments: readonly string[];
}

const NAME_DATE = /(?<!\d)(\d{2})(\d{2})(\d{4}|\d{2})(?!\d)/;

const AGENDA_FILE = /^(?:agenda\s*(?:\d{6}(?:\d{2})?|\d{1,2}-\d{1,2}-\d{2}(?:\d{2})?)(?!\d)|\d{6}(?:\d{2})?\.\w+$)/i;

const FOLDER_DATE = /(?<!\d)(\d{1,2})-(\d{1,2})-(\d{4}|\d{2})(?!\d)/;

function dateIn(name: string, pattern: RegExp): string | null {
  const match = pattern.exec(name);
  if (match === null) {
    return null;
  }
  return calendarIsoDate(
    fullYear(requireMatchGroup(match, 3)),
    Number(requireMatchGroup(match, 1)),
    Number(requireMatchGroup(match, 2)),
  );
}

function kindOf(name: string): MeetingType {
  const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/(\d)([A-Za-z])/g, "$1 $2");
  return normalizeMeetingType({
    name: words.replace(/\bcancel\w*/gi, ""),
    declared: null,
    cancelled: false,
    printedNotice: null,
    comment: null,
    fileSuffix: null,
    bodyLabel: null,
    bodyName: null,
  });
}

interface Placed {
  readonly date: string;
  readonly kind: MeetingType;
  readonly document: DnnDocument;
}

function place(file: DnnFile, page: DnnModulePage): Placed | null {
  const nameDate = dateIn(file.name, NAME_DATE);
  const folder = [...file.folders].reverse().find((f) => dateIn(f, FOLDER_DATE) !== null);
  const document = (role: DnnDocumentRole): DnnDocument => ({ role, fileId: file.id, title: file.name, page });
  if (folder !== undefined) {
    const folderDate = String(dateIn(folder, FOLDER_DATE));
    const isAgenda = AGENDA_FILE.test(file.name);
    return {
      date: folderDate,
      kind: isAgenda ? kindOf(file.name) : kindOf(folder),
      document: document(isAgenda ? DnnDocumentRole.Agenda : DnnDocumentRole.Other),
    };
  }
  if (nameDate === null) {
    return null;
  }
  const path = [...file.folders, file.name].join("/");
  const role = /minutes/i.test(path)
    ? DnnDocumentRole.Minutes
    : /agenda/i.test(path) ? DnnDocumentRole.Agenda : DnnDocumentRole.Other;
  return { date: nameDate, kind: kindOf(file.name), document: document(role) };
}

export function readDnnMeetings(pages: readonly DnnPageFiles[]): DnnReading {
  const groups = new Map<string, { date: string; kind: MeetingType; pageUrl: string; documents: DnnDocument[] }>();
  const passedOver: string[] = [];
  const notDocuments: string[] = [];
  for (const { page, files } of pages) {
    for (const file of files) {
      const path = [...file.folders, file.name].join("/");
      if (!isMeetingDocumentName(file.name)) {
        notDocuments.push(path);
        continue;
      }
      const placed = place(file, page);
      if (placed === null) {
        passedOver.push(path);
        continue;
      }
      const key = placed.kind === MeetingType.Regular ? placed.date : `${placed.date}:${placed.kind}`;
      const group = groups.get(key);
      if (group === undefined) {
        groups.set(key, { date: placed.date, kind: placed.kind, pageUrl: page.pageUrl, documents: [placed.document] });
      } else {
        group.documents.push(placed.document);
      }
    }
  }

  for (const [key, group] of [...groups]) {
    const sameDay = [...groups].filter(([k, g]) => k !== key && g.date === group.date);
    const only = sameDay.length === 1 ? sameDay[0] : undefined;
    if (only !== undefined && !group.documents.some((d) => d.role === DnnDocumentRole.Agenda)) {
      only[1].documents.push(...group.documents);
      groups.delete(key);
    }
  }
  const meetings = [...groups]
    .map(([key, group]): DnnMeeting => {
      const agenda = group.documents.find((d) => d.role === DnnDocumentRole.Agenda);
      const named = agenda === undefined ? requireIndex(group.documents, 0, `meeting ${key}'s files`) : agenda;
      return {
        key,
        date: group.date,
        kind: group.kind,
        name: named.title.replace(/\.[^.]+$/, ""),
        documents: Object.freeze([...group.documents]),
        pageUrl: group.pageUrl,
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
  return {
    meetings: Object.freeze(meetings),
    passedOver: Object.freeze(passedOver),
    notDocuments: Object.freeze(notDocuments),
  };
}

function files(meeting: DnnMeeting, role: DnnDocumentRole): boolean {
  return meeting.documents.some((d) => d.role === role);
}

export function minutesFiledAlone(meeting: DnnMeeting): DnnDocument | null {
  return files(meeting, DnnDocumentRole.Agenda)
    ? null
    : (meeting.documents.find((d) => d.role === DnnDocumentRole.Minutes) ?? null);
}

export function awaitsMinutes(meeting: DnnMeeting): boolean {
  return files(meeting, DnnDocumentRole.Agenda) && !files(meeting, DnnDocumentRole.Minutes);
}

export interface MinutesJoin {
  readonly meetings: readonly DnnMeeting[];

  readonly target: string | null;
}

export function joinMinutesToDay(meetings: readonly DnnMeeting[], from: DnnMeeting, day: string): MinutesJoin {
  const targets = meetings.filter((m) => m.date === day && awaitsMinutes(m));
  const [target] = targets;
  if (target === undefined || targets.length > 1) {
    return { meetings, target: null };
  }
  return {
    meetings: Object.freeze(
      meetings
        .filter((m) => m.key !== from.key)
        .map((m) => (m.key === target.key ? { ...m, documents: Object.freeze([...m.documents, ...from.documents]) } : m)),
    ),
    target: target.key,
  };
}
