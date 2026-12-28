import type { OnBaseClient } from "../../../clients/onbase/client.js";
import type { OnBaseSearchPageMeeting } from "../../../clients/onbase/search-page.js";

export const ROW_SEARCH_START_WITHOUT_FLOOR = "1900-01-01";

export const ROW_SEARCH_LOOKAHEAD_DAYS = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

export function onbaseQueryDate(date: Date): string {
  return `${String(date.getUTCMonth() + 1)}/${String(date.getUTCDate())}/${String(date.getUTCFullYear())}`;
}

function queryDay(day: number): string {
  return onbaseQueryDate(new Date(day * DAY_MS));
}

async function searchDays(
  client: OnBaseClient,
  instanceCode: string,
  meetingTypeIds: readonly number[],
  firstDay: number,
  lastDay: number,
): Promise<readonly OnBaseSearchPageMeeting[]> {
  const page = await client.searchMeetingRows(instanceCode, {
    dropid: 11,
    mtids: meetingTypeIds,
    dropsv: queryDay(firstDay),
    dropev: queryDay(lastDay),
  });
  if (!page.searchLimitReached) {
    return page.meetings;
  }
  if (firstDay === lastDay) {
    throw new Error(
      `ONBASE_ROW_SEARCH_DAY_OVER_LIMIT: OnBase meeting-row Search for instanceCode=${instanceCode} reported its search limit for ${queryDay(firstDay)} alone, a day no narrower query can split`,
    );
  }
  const middle = Math.floor((firstDay + lastDay) / 2);
  const older = await searchDays(client, instanceCode, meetingTypeIds, firstDay, middle);
  const newer = await searchDays(client, instanceCode, meetingTypeIds, middle + 1, lastDay);
  return [...older, ...newer];
}

export async function fetchRowSearchMeetings(
  client: OnBaseClient,
  instanceCode: string,
  meetingTypeIds: readonly number[],
  archiveFloorDate: string | null,
  nowMs: number,
): Promise<readonly OnBaseSearchPageMeeting[]> {
  const start = archiveFloorDate === null ? ROW_SEARCH_START_WITHOUT_FLOOR : archiveFloorDate;
  const firstDay = Date.parse(`${start}T00:00:00.000Z`) / DAY_MS;
  const lastDay = Math.floor(nowMs / DAY_MS) + ROW_SEARCH_LOOKAHEAD_DAYS;
  return Object.freeze(await searchDays(client, instanceCode, meetingTypeIds, firstDay, lastDay));
}
