import { classifyAttachment } from "./attachment-kind.js";
import { freshAttachment, normalizeMeetingType, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import type {
  AgendaCenterOutlineItem,
  AgendaCenterPublication,
} from "../../clients/civicplus-agendacenter/outline.js";
import type { AgendaCenterRow } from "../../clients/civicplus-agendacenter/listing.js";
import type { CivicPlusAgendaCenterClient } from "../../clients/civicplus-agendacenter/client.js";
import type { MeetingType, ParsedAgendaItem } from "@councilalerts/civic-sources";

export interface HostedMeeting {

  readonly date: string;

  readonly startMinutes: number | null;

  readonly meetingType: MeetingType | null;
}

export interface HostedAgenda {
  (meeting: HostedMeeting): Promise<AgendaCenterPublication | null>;
}

function rowsByDate(rows: readonly AgendaCenterRow[]): ReadonlyMap<string, readonly AgendaCenterRow[]> {
  const byDate = new Map<string, AgendaCenterRow[]>();
  for (const row of rows) {
    byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]);
  }
  return byDate;
}

function readOnce<V>(cache: Map<string, Promise<V>>, key: string, read: (key: string) => Promise<V>): Promise<V> {
  const started = cache.get(key);
  if (started !== undefined) {
    return started;
  }
  const reading = read(key);
  cache.set(key, reading);
  return reading;
}

export function bindHostedAgenda(client: CivicPlusAgendaCenterClient, categoryId: number): HostedAgenda {
  let categoryRows: Promise<ReadonlyMap<string, readonly AgendaCenterRow[]>> | null = null;
  const publicationsRead = new Map<string, Promise<AgendaCenterPublication>>();
  const startsRead = new Map<string, Promise<number | null>>();
  const readPublication = (key: string): Promise<AgendaCenterPublication> =>
    readOnce(publicationsRead, key, (k) => client.readPublication(k));
  const readStartMinutes = (agendaUrl: string): Promise<number | null> =>
    readOnce(startsRead, agendaUrl, (url) => client.readStartMinutes(url));
  return async (meeting) => {
    categoryRows ??= client.fetchMeetings(categoryId).then(rowsByDate);
    const rows = ((await categoryRows).get(meeting.date) ?? []).filter(
      (row) =>
        meeting.meetingType === null ||
        normalizeMeetingType({
          name: row.title,
          declared: null,
          cancelled: false,
          printedNotice: null,
          comment: null,
          fileSuffix: null,
          bodyLabel: null,
          bodyName: null,
        }) === meeting.meetingType,
    );
    const publications: AgendaCenterPublication[] = [];
    for (const row of rows) {
      publications.push(await readPublication(row.agendaFileKey));
    }
    if (publications.length <= 1) {
      return publications[0] ?? null;
    }
    const matching: AgendaCenterPublication[] = [];
    for (const publication of publications) {
      if (meeting.startMinutes !== null && (await readStartMinutes(publication.agendaUrl)) === meeting.startMinutes) {
        matching.push(publication);
      }
    }
    const [only, ...others] = matching;
    return only !== undefined && others.length === 0 ? only : null;
  };
}

export function projectHostedAgendaItems(items: readonly AgendaCenterOutlineItem[]): readonly ParsedAgendaItem[] {
  return Object.freeze(
    items.map((item) =>
      Object.freeze({
        number: item.title,
        title: item.title,
        section: null,
        action: null,
        description: null,
        attachments: Object.freeze(
          item.files.map((file) =>
            freshAttachment({
              url: file.url,
              title: file.name,
              attachmentType: classifyAttachment(file.name, file.url),
              downloadAccess: OPEN_DOWNLOAD_ACCESS,
            }),
          ),
        ),
      }),
    ),
  );
}
