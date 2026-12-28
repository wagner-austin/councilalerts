import { isMeetingDocumentUrl } from "../meeting-document-url.js";
import { isYouTubeRecordingUrl } from "../recording-url.js";
import { MeetingType, normalizeMeetingType } from "@councilalerts/civic-sources";
import { requireMatchGroup, calendarIsoDate, requireMonthNumber } from "@councilalerts/shared";

import type { WordpressPage } from "./pages.js";
import { MONTH_DAY, tokenizeYearPage, YearPageTokenKind } from "./tokens.js";
import type { YearPageToken } from "./tokens.js";
import type { FileRootMove } from "@councilalerts/civic-sources";

export enum YearPageDocumentRole {
  Agenda = "agenda",
  Packet = "packet",
  Minutes = "minutes",
  Recording = "recording",
  Other = "other",
}

export interface YearPageDocument {

  readonly role: YearPageDocumentRole;

  readonly url: string;

  readonly title: string;
}

export interface YearPageMeeting {

  readonly key: string;

  readonly date: string;

  readonly names: readonly string[];

  readonly documents: readonly YearPageDocument[];

  readonly pageUrl: string;
}

export interface YearPagePassedOver {

  readonly href: string;

  readonly text: string;
}

export interface YearPageReading {

  readonly meetings: readonly YearPageMeeting[];

  readonly passedOver: readonly YearPagePassedOver[];
}

interface Heading {
  readonly name: string;
  readonly date: string;
  readonly kind: MeetingType;
  readonly role: YearPageDocumentRole | null;
}

interface Gathering {
  readonly key: string;
  readonly date: string;
  readonly names: string[];
  readonly documents: YearPageDocument[];
}

function roleNamed(text: string): YearPageDocumentRole | null {
  if (/minutes/i.test(text)) {
    return YearPageDocumentRole.Minutes;
  }
  if (/packet/i.test(text)) {
    return YearPageDocumentRole.Packet;
  }
  return /agenda/i.test(text) ? YearPageDocumentRole.Agenda : null;
}

function readHeading(name: string, year: number): Heading {
  const monthDay = MONTH_DAY.exec(name);
  if (monthDay === null) {
    throw new Error(`WORDPRESS_YEAR_PAGE_MALFORMED: heading "${name}" names no month and day`);
  }
  const month = requireMonthNumber(requireMatchGroup(monthDay, 1));
  const date = calendarIsoDate(year, month, Number(requireMatchGroup(monthDay, 2)));
  if (date === null) {
    throw new Error(`WORDPRESS_YEAR_PAGE_MALFORMED: heading "${name}" names a day ${String(year)} does not have`);
  }
  return {
    name,
    date,
    kind: normalizeMeetingType({
      name: name.replace(/\bcancel\w*/gi, ""),
      declared: null,
      cancelled: false,
      printedNotice: null,
      comment: null,
      fileSuffix: null,
      bodyLabel: null,
      bodyName: null,
    }),
    role: roleNamed(name.replace(MONTH_DAY, "")),
  };
}

function moved(href: string, moves: readonly FileRootMove[]): string {
  const move = moves.find((m) => href.startsWith(m.retired));
  return move === undefined ? href : `${move.current}${href.slice(move.retired.length)}`;
}

function namesChild(href: string, slug: string): boolean {
  const segments = href.replace(/\/+$/, "").split("/");
  return segments.at(-2) === slug;
}

function streamsOf(yearPage: WordpressPage, children: readonly WordpressPage[]): readonly (readonly YearPageToken[])[] {
  const own = tokenizeYearPage(yearPage.contentHtml).filter(
    (t) => !(t.href !== null && namesChild(t.href, yearPage.slug)),
  );
  const childStreams = children.map((child): readonly YearPageToken[] => {
    const heading: YearPageToken = { kind: YearPageTokenKind.Heading, text: child.title, href: null };
    const body = tokenizeYearPage(child.contentHtml);
    const linksFiles = body.some(
      (t) => t.href !== null && (isMeetingDocumentUrl(t.href) || isYouTubeRecordingUrl(t.href)),
    );
    if (!linksFiles) {
      return [heading, { kind: YearPageTokenKind.Link, text: child.title, href: child.link }];
    }

    return [heading, ...body.map((t) => (t.kind === YearPageTokenKind.Heading ? { ...t, kind: YearPageTokenKind.Text } : t))];
  });
  return [own, ...childStreams];
}

function roleOf(token: YearPageToken, intro: YearPageDocumentRole | null, heading: Heading): YearPageDocumentRole {
  const own = roleNamed(token.text);
  if (own !== null) {
    return own;
  }
  if (intro !== null) {
    return intro;
  }
  return heading.role === null ? YearPageDocumentRole.Other : heading.role;
}

function joinBareMinutes(gatherings: Map<string, Gathering>): void {
  for (const gathering of [...gatherings.values()]) {
    const bare = gathering.documents.every((d) => d.role === YearPageDocumentRole.Minutes);
    const sameDay = [...gatherings.values()].filter((g) => g !== gathering && g.date === gathering.date);
    const only = sameDay.length === 1 ? sameDay[0] : undefined;
    if (bare && only !== undefined) {
      only.names.push(...gathering.names);
      only.documents.push(...gathering.documents);
      gatherings.delete(gathering.key);
    }
  }
}

export function readYearPage(
  yearPage: WordpressPage,
  year: number,
  children: readonly WordpressPage[],
  moves: readonly FileRootMove[],
): YearPageReading {
  const gatherings = new Map<string, Gathering>();
  const passedOver: YearPagePassedOver[] = [];
  const childLinks = new Set(children.map((c) => c.link));
  for (const stream of streamsOf(yearPage, children)) {
    let heading: Heading | null = null;
    let intro: YearPageDocumentRole | null = null;
    for (const token of stream) {
      if (token.kind === YearPageTokenKind.Heading) {
        heading = readHeading(token.text, year);
        intro = null;
      } else if (heading !== null && token.href === null) {

        intro = /[a-z]/i.test(token.text) ? roleNamed(token.text) : intro;
      } else if (heading !== null && token.href !== null) {
        const href = moved(token.href, moves);
        const recording = isYouTubeRecordingUrl(href);
        if (!recording && !isMeetingDocumentUrl(href) && !childLinks.has(href)) {
          passedOver.push({ href: token.href, text: token.text });
          continue;
        }
        const role = recording ? YearPageDocumentRole.Recording : roleOf(token, intro, heading);
        intro = roleNamed(token.text) === null ? intro : null;
        const key = heading.kind === MeetingType.Regular ? heading.date : `${heading.date}:${heading.kind}`;
        const gathering = gatherings.get(key);
        const into: Gathering = gathering === undefined
          ? { key, date: heading.date, names: [], documents: [] }
          : gathering;
        if (!into.names.includes(heading.name)) {
          into.names.push(heading.name);
        }
        into.documents.push({ role, url: href, title: token.text });
        gatherings.set(key, into);
      }
    }
  }
  joinBareMinutes(gatherings);
  return {
    meetings: Object.freeze(
      [...gatherings.values()].map((g) => ({
        key: g.key,
        date: g.date,
        names: Object.freeze([...g.names]),
        documents: Object.freeze([...g.documents]),
        pageUrl: yearPage.link,
      })),
    ),
    passedOver: Object.freeze(passedOver),
  };
}
