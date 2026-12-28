export function buildCivicClerkApiBase(tenant: string): string {
  return `https://${tenant}.api.civicclerk.com/v1`;
}

export function buildCivicClerkPortalBase(tenant: string): string {
  return `https://${tenant}.portal.civicclerk.com`;
}

export function buildCivicClerkEventsUrl(apiBase: string, categoryId: number): string {
  const filter = encodeURIComponent(`categoryId eq ${String(categoryId)}`);
  return `${apiBase}/Events?$filter=${filter}&$orderby=startDateTime%20asc`;
}

export function buildCivicClerkMeetingUrl(apiBase: string, agendaId: number): string {
  return `${apiBase}/Meetings/${String(agendaId)}`;
}

export function buildCivicClerkMeetingFileUrl(apiBase: string, fileId: number): string {
  return `${apiBase}/Meetings/GetMeetingFileStream(fileId=${String(fileId)},plainText=false)`;
}

export function buildCivicClerkAttachmentFileUrl(apiBase: string, attachmentId: number): string {
  return `${apiBase}/Meetings/GetAttachmentFile(fileId=${String(attachmentId)})`;
}

export function buildCivicClerkItemReportUrl(apiBase: string, agendaId: number, reportId: number): string {
  return `${buildCivicClerkMeetingUrl(apiBase, agendaId)}?reportId=${String(reportId)}`;
}

export function buildCivicClerkPortalEventUrl(portalBase: string, eventId: number): string {
  return `${portalBase}/event/${String(eventId)}/files`;
}
