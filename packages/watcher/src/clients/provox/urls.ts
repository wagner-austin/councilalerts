import { PROVOX_BASE_URL } from "./constants.js";

export function buildMeetingListUrl(agendasuiteCity: string): string {
  return `${PROVOX_BASE_URL}/iip/${agendasuiteCity}/meeting/list`;
}

export function buildMeetingYearUrl(
  agendasuiteCity: string,
  year: number,
): string {
  return `${PROVOX_BASE_URL}/iip/${agendasuiteCity}/meeting/year/${String(year)}`;
}

export function buildMeetingDetailUrl(
  agendasuiteCity: string,
  meetingId: string,
): string {
  return `${PROVOX_BASE_URL}/iip/${agendasuiteCity}/meeting/details/${meetingId}`;
}

export function buildAgendaItemDetailUrl(agendasuiteCity: string, agendaItemId: string): string {
  return `${PROVOX_BASE_URL}/iip/${agendasuiteCity}/agendaitem/details/${agendaItemId}`;
}
