const CALENDAR_FIRST_DAY = "1753-01-01";

const CALENDAR_LAST_DAY = "9999-12-31";

export function buildEScribeBase(tenant: string): string {
  return `https://pub-${tenant}.escribemeetings.com`;
}

export function buildEScribeCalendarUrl(base: string): string {
  return `${base}/MeetingsCalendarView.aspx/GetCalendarMeetings`;
}

export function buildEScribeCalendarBody(): string {
  return JSON.stringify({ calendarStartDate: CALENDAR_FIRST_DAY, calendarEndDate: CALENDAR_LAST_DAY });
}

export function buildEScribeFileUrl(base: string, documentId: number): string {
  return `${base}/FileStream.ashx?DocumentId=${String(documentId)}`;
}
