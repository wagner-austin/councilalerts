import { requireNullableCalendarDate, toIsoDate } from "@councilalerts/shared";

const MS_PER_DAY = 86_400_000;

export function buildPrimeGovBase(tenant: string): string {
  return `https://${tenant}.primegov.com`;
}

export function buildPrimeGovArchivedYearsUrl(base: string): string {
  return `${base}/api/v2/PublicPortal/GetArchivedMeetingYears`;
}

export function buildPrimeGovArchivedMeetingsUrl(
  base: string,
  year: number,
  committeeId: number,
): string {
  return (
    `${base}/api/v2/PublicPortal/ListArchivedMeetingsByCommitteeId` +
    `?year=${String(year)}&committeeId=${String(committeeId)}`
  );
}

export function buildPrimeGovUpcomingMeetingsUrl(base: string): string {
  return `${base}/api/v2/PublicPortal/ListUpcomingMeetings`;
}

export function buildPrimeGovMeetingPageUrl(base: string, templateId: number): string {
  return `${base}/Portal/Meeting?meetingTemplateId=${String(templateId)}`;
}

export function buildPrimeGovDocumentUrl(base: string, templateId: number): string {
  return `${base}/Public/CompiledDocument?meetingTemplateId=${String(templateId)}&compileOutputType=1`;
}

export function buildPrimeGovAttachmentUrl(base: string, historyId: string): string {
  return `${base}/api/compilemeetingattachmenthistory/historyattachment/?historyId=${historyId}`;
}

export function buildPrimeGovLegacyAttachmentUrl(base: string, attachmentId: number): string {
  return `${base}/meeting/attachment/${String(attachmentId)}.pdf`;
}

export function buildPrimeGovReportDocumentUrl(base: string, documentId: number): string {
  return `${base}/meeting/document/${String(documentId)}.pdf`;
}

export function buildPrimeGovSectionAttachmentUrl(base: string, sectionAttachmentId: number): string {
  return `${base}/meetings/sectionattachment?id=${String(sectionAttachmentId)}`;
}

export function buildPrimeGovAttachedDocUrl(base: string, documentId: number): string {
  return `${base}/api/portal/DownloadSystemItemAttachedDocToBrowser/${String(documentId)}`;
}

export function buildPrimeGovSearchUrl(base: string): string {
  return `${base}/api/v2/PublicPortal/search`;
}

function nextIsoDate(date: string): string {
  const day = requireNullableCalendarDate(date, "PrimeGov search date");
  return toIsoDate(new Date(Date.parse(`${String(day)}T00:00:00Z`) + MS_PER_DAY));
}

export function buildPrimeGovSearchForm(committeeId: number, date: string): string {
  return new URLSearchParams({
    CommitteeId: String(committeeId),
    MeetingDateFrom: date,
    MeetingDateTo: nextIsoDate(date),
    IsFromAdvanceSearch: "true",
  }).toString();
}

export function buildPrimeGovItemUrl(base: string, itemUuid: string): string {
  return `${base}/api/systemitem/GetForPortalV1/?id=${itemUuid}`;
}

const PRIMEGOV_TEMPLATE_ID = /^\d+$/;

export function parsePrimeGovMeetingTemplateParam(
  url: string,
): { readonly paramName: "meetingTemplateId"; readonly paramValue: string } | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (!parsed.hostname.endsWith(".primegov.com")) return null;
  const templateId = parsed.searchParams.get("meetingTemplateId");
  if (templateId === null || !PRIMEGOV_TEMPLATE_ID.test(templateId)) return null;
  return Object.freeze({ paramName: "meetingTemplateId", paramValue: templateId });
}
