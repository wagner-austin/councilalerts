import { normalizeMeetingType } from "@councilalerts/civic-sources";
import type { MeetingType } from "@councilalerts/civic-sources";
import { requireMatchGroup } from "@councilalerts/shared";

import type { LaserficheDocument } from "./client.js";
import { isNumberedReportName, readLaserficheItems } from "./items.js";
import type { LaserficheItem } from "./items.js";
import type { LaserficheEntry } from "./listing.js";
import { calendarDateIn } from "./meetings.js";
import { isReadableDocument } from "./minutes.js";

export const LASERFICHE_AGENDA_PACKET_FOLDER = "Agenda Packet";

export const LASERFICHE_APPROVED_MINUTES_FOLDER = "Approved Minutes";

const VIDEO_LINK_EXTENSION = /^html?$/i;

const MEETING_FOLDER_NAME = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+-\s+(\S.*))?$/;

const NUMBERED_ZERO = /^0+\s*-\s*(\S.*)$/;

const AGENDA_TITLE = /^(?!on the\s)(?:[a-z ]+? (?:- )?)?agenda(?: for .+)?$/i;

export interface LaserficheMeetingFolder {

  readonly folder: LaserficheEntry;

  readonly documents: readonly LaserficheDocument[];
}

export interface LaserficheMeetingFolderName {

  readonly date: string;

  readonly kind: MeetingType;
}

export interface LaserficheFolderMeeting {

  readonly folderId: number;

  readonly date: string;

  readonly kind: MeetingType;

  readonly name: string;

  readonly agenda: LaserficheDocument | null;

  readonly minutes: LaserficheDocument | null;

  readonly items: readonly LaserficheItem[];

  readonly further: readonly LaserficheDocument[];

  readonly recording: LaserficheDocument | null;

  readonly notDocuments: readonly LaserficheDocument[];
}

export function isLaserficheVideoLink(entry: LaserficheEntry): boolean {
  return entry.isElectronic && VIDEO_LINK_EXTENSION.test(entry.extension);
}

export function readLaserficheMeetingFolderName(name: string): LaserficheMeetingFolderName | null {
  const date = calendarDateIn(name, MEETING_FOLDER_NAME);
  return date === null
    ? null
    : {
      date,
      kind: normalizeMeetingType({
        name,
        declared: null,
        cancelled: false,
        printedNotice: null,
        comment: null,
        fileSuffix: null,
        bodyLabel: null,
        bodyName: null,
      }),
    };
}

export function isLaserficheAgendaName(name: string): boolean {
  const zero = NUMBERED_ZERO.exec(name);
  return zero !== null && AGENDA_TITLE.test(requireMatchGroup(zero, 1).trim());
}

function packetNumberingName(record: LaserficheDocument): string {
  const own = record.entry.name;
  const itemFolder = record.folders[1];
  return itemFolder === undefined || isNumberedReportName(own) ? own : itemFolder;
}

export function readLaserficheMeetingFolder(
  meeting: LaserficheMeetingFolder,
  name: LaserficheMeetingFolderName,
): LaserficheFolderMeeting {
  const under = (folder: string): readonly LaserficheDocument[] =>
    meeting.documents.filter((d) => d.folders[0] === folder);
  const packet = under(LASERFICHE_AGENDA_PACKET_FOLDER);
  const minutes = under(LASERFICHE_APPROVED_MINUTES_FOLDER);
  const elsewhere = meeting.documents.filter(
    (d) => d.folders[0] !== LASERFICHE_AGENDA_PACKET_FOLDER && d.folders[0] !== LASERFICHE_APPROVED_MINUTES_FOLDER,
  );
  const agenda = packet.find((d) => d.folders.length === 1 && isLaserficheAgendaName(d.entry.name)) ?? null;
  const records = [
    ...packet.filter((d) => d !== agenda && d.folders.length === 1),
    ...packet.filter((d) => d.folders.length > 1),
  ];
  const reading = readLaserficheItems(records, packetNumberingName);
  const zero = reading.items.filter((item) => item.number === "0");
  const loose = elsewhere.filter((d) => isReadableDocument(d.entry));
  const recording = elsewhere.find((d) => d.folders.length === 0 && isLaserficheVideoLink(d.entry)) ?? null;
  return {
    folderId: meeting.folder.id,
    date: name.date,
    kind: name.kind,
    name: meeting.folder.name,
    agenda,
    minutes: minutes[0] ?? null,
    items: Object.freeze(reading.items.filter((item) => item.number !== "0")),
    further: Object.freeze([...zero.flatMap((item) => item.reports), ...reading.unnumbered, ...minutes.slice(1), ...loose]),
    recording,
    notDocuments: Object.freeze([...reading.notDocuments, ...elsewhere.filter((d) => !isReadableDocument(d.entry))]),
  };
}
