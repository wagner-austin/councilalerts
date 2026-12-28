import { listedRecording, SCORECARD_FLOOR_DATE } from "@councilalerts/civic-sources";
import { listedRecordingUnheld } from "../structural-meeting-parser-helpers.js";
import type { ListedRecording } from "@councilalerts/civic-sources";

import type { ParserContext } from "../registry.js";

export interface MeetingPageReader<TEntry, TPage> {

  readonly dateOf: (entry: TEntry) => string;

  readonly memberOf: (entry: TEntry) => string;

  readonly readPage: (entry: TEntry) => Promise<TPage>;

  readonly recordingOf: (
    page: TPage,
    entry: TEntry,
    pages: ReadonlyMap<TEntry, TPage>,
  ) => string | null;
}

export interface MeetingPageWalk<TEntry, TPage> {

  readonly recordingOf: ((entry: TEntry) => ListedRecording | null) | null;

  readonly rereads: (entry: TEntry) => boolean;

  readonly pageOf: (entry: TEntry) => TPage | undefined;
}

const NOT_COUNTING = Object.freeze({
  recordingOf: null,
  rereads: (): boolean => false,
  pageOf: (): undefined => undefined,
});

export async function walkMeetingPages<TEntry, TPage>(
  ctx: ParserContext,
  jurisdiction: string,
  bodySlug: string,
  entries: readonly TEntry[],
  reader: MeetingPageReader<TEntry, TPage>,
): Promise<MeetingPageWalk<TEntry, TPage>> {
  if (!(await ctx.recordingCountDue())) {
    return NOT_COUNTING;
  }
  const pages = new Map<TEntry, TPage>();
  for (const entry of entries) {
    if (reader.dateOf(entry) >= SCORECARD_FLOOR_DATE) {
      pages.set(entry, await reader.readPage(entry));
    }
  }
  const held = await ctx.getHeldRecordingUrls(jurisdiction, bodySlug);
  const shown = (entry: TEntry): string | null => {
    const page = pages.get(entry);
    return page === undefined ? null : reader.recordingOf(page, entry, pages);
  };
  return {
    recordingOf: (entry) => listedRecording(shown(entry), reader.memberOf(entry)),
    rereads: (entry): boolean => listedRecordingUnheld(held, reader.memberOf(entry), shown(entry)),
    pageOf: (entry) => pages.get(entry),
  };
}
