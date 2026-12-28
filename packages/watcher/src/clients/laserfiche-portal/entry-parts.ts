import type { HttpClient } from "@councilalerts/shared";
import { realSleep, requireIndex, requireMatchGroup } from "@councilalerts/shared";
import { finalizeParsedMeeting, requirePageSpan } from "@councilalerts/civic-sources";
import type {
  ParsedAgendaItem,
  ParsedAttachment,
  ParsedMeeting,
  PageSpan,
  ExtractClient,
} from "@councilalerts/civic-sources";
import { createRealLaserfichePortalClient } from "./client.js";

export const LASERFICHE_PART_PAGES = 200;

export const LASERFICHE_PART_PIXELS = 2_000_000_000;

export interface LaserficheEntryLink {

  readonly root: string;

  readonly entryId: number;

  readonly repo: string;
}

export interface LaserficheEntryPartsReader {

  readonly refused: (urls: readonly string[]) => Promise<ReadonlySet<string>>;

  readonly pagePixels: (link: LaserficheEntryLink) => Promise<readonly number[]>;
}

const VIEWER_PAGE = /^(https?:\/\/[^?#]+)\/DocView\.aspx$/i;

const ENTRY_ID = /^\d+$/;

export function laserficheEntryLink(url: string): LaserficheEntryLink | null {
  const query = url.indexOf("?");
  const page = VIEWER_PAGE.exec(query < 0 ? url : url.slice(0, query));
  if (page === null) {
    return null;
  }
  const params = new URLSearchParams(query < 0 ? "" : url.slice(query + 1));
  const id = params.get("id");
  const repo = params.get("repo");
  if (id === null || !ENTRY_ID.test(id) || repo === null || repo === "") {
    return null;
  }
  return { root: requireMatchGroup(page, 1), entryId: Number(id), repo };
}

export function laserficheEntryPartsReader(
  city: string,
  http: HttpClient,
  files: Pick<ExtractClient, "fetchWafFile">,
  refused: (urls: readonly string[]) => Promise<ReadonlySet<string>>,
): LaserficheEntryPartsReader {
  return {
    refused,
    pagePixels: (link) =>
      createRealLaserfichePortalClient(city, link.root, link.repo, http, files, realSleep).entryPagePixels(
        link.entryId,
      ),
  };
}

export async function expandLaserficheEntryParts(
  items: readonly ParsedAgendaItem[],
  reader: LaserficheEntryPartsReader,
): Promise<readonly ParsedAgendaItem[]> {
  const viewers = new Map<string, LaserficheEntryLink>();
  for (const item of items) {
    for (const attachment of item.attachments) {
      const link = attachment.pages === null ? laserficheEntryLink(attachment.url) : null;
      if (link !== null) {
        viewers.set(attachment.url, link);
      }
    }
  }
  if (viewers.size === 0) {
    return items;
  }
  const refused = await reader.refused([...viewers.keys()]);
  if (refused.size === 0) {
    return items;
  }
  const spans = new Map<string, readonly PageSpan[]>();
  for (const [url, link] of viewers) {
    if (refused.has(url)) {
      spans.set(url, laserficheParts(await reader.pagePixels(link)));
    }
  }
  return items.map((item) => ({
    ...item,
    attachments: item.attachments.flatMap((attachment) => {
      const parts = attachment.pages === null ? spans.get(attachment.url) : undefined;
      return parts === undefined || parts.length === 0 ? [attachment] : partsOf(attachment, parts);
    }),
  }));
}

export async function withLaserficheEntryParts(
  meeting: ParsedMeeting,
  reader: LaserficheEntryPartsReader,
): Promise<ParsedMeeting> {
  const agendaItems = await expandLaserficheEntryParts(meeting.agendaItems, reader);
  return agendaItems === meeting.agendaItems ? meeting : finalizeParsedMeeting({ ...meeting, agendaItems });
}

export function laserficheParts(pagePixels: readonly number[]): readonly PageSpan[] {
  const spans: PageSpan[] = [];
  let first = 1;
  let pixels = 0;
  pagePixels.forEach((page, index) => {
    const number = index + 1;
    const full =
      number > first && (number - first >= LASERFICHE_PART_PAGES || pixels + page > LASERFICHE_PART_PIXELS);
    if (full) {
      spans.push(requirePageSpan(first, number - 1, "Laserfiche part"));
      first = number;
      pixels = 0;
    }
    pixels += page;
  });
  if (pagePixels.length > 0) {
    spans.push(requirePageSpan(first, pagePixels.length, "Laserfiche part"));
  }
  return Object.freeze(spans);
}

function partsOf(attachment: ParsedAttachment, spans: readonly PageSpan[]): readonly ParsedAttachment[] {
  const pageCount = requireIndex(spans, spans.length - 1, "Laserfiche parts").last;
  return spans.map((span) => ({
    ...attachment,
    title: `${attachment.title} (pages ${String(span.first)}-${String(span.last)} of ${String(pageCount)})`,
    pages: span,
  }));
}
