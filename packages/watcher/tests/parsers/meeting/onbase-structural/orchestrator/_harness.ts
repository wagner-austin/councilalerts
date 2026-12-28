export function searchPageHtml(payload: object): string {
  return `<html><body><script>showSearchResults(new SearchResults(${JSON.stringify(payload)}))</script></body></html>`;
}

export function outlineHtml(
  entries: readonly { readonly itemId: number; readonly isSection: boolean; readonly label: string }[],
): string {
  const anchors = entries
    .map(
      (e) =>
        `<a href="javascript:loadAgendaItem(${String(e.itemId)},${String(e.isSection)})">${e.label}</a>`,
    )
    .join("\n");
  return `<html><body><div id="main-content">${anchors}</div></body></html>`;
}

export function itemDetailHtml(
  title: string,
  attachments: readonly { readonly downloadFileName: string; readonly label: string; readonly meetingId: number; readonly itemId: number; readonly publishId: number; readonly documentType: 1 | 2 }[],
): string {
  const links = attachments
    .map(
      (a) =>
        `<a href="/OnBaseAgendaOnlineIAC/Documents/DownloadFile/${a.downloadFileName}?documentType=${String(a.documentType)}&meetingId=${String(a.meetingId)}&itemId=${String(a.itemId)}&publishId=${String(a.publishId)}&isSection=False&isAttachment=True">${a.label}</a>`,
    )
    .join("\n");
  const supportingDocsBlock =
    attachments.length > 0
      ? `<h2 class="header item-view-header">Supporting Documents</h2><div>${links}</div>`
      : "";
  return `<html><body><h2 class="header item-view-title">Item Details</h2><span class="item-view-title-text">${title}</span>${supportingDocsBlock}</body></html>`;
}

export const IAC_SEARCH_PAGE = searchPageHtml({
  Meetings: [
    {
      ID: 5109,
      Name: "IAC REGULAR MEETING",
      MeetingTypeName: "IAC REGULAR",
      Time: "2026-05-06T16:00:00-07:00",
      IsAgendaAvailable: true,
      IsMinutesAvailable: false,
      AgendaUniqueName: "IAC_REGULAR_5109_Agenda_5_6_2026_4_00_00_PM",
      MinutesUniqueName: "",
      LatestDocumentType: 1,
    },
    {
      ID: 4066,
      Name: "IAC REGULAR MEETING",
      MeetingTypeName: "IAC REGULAR",
      Time: "2024-08-14T16:00:00-07:00",
      IsAgendaAvailable: true,
      IsMinutesAvailable: true,
      AgendaUniqueName: "IAC_REGULAR_4066_Agenda_8_14_2024_4_00_00_PM",
      MinutesUniqueName: "IAC_REGULAR_4066_Minutes_8_14_2024_4_00_00_PM",
      LatestDocumentType: 2,
    },
  ],
});
