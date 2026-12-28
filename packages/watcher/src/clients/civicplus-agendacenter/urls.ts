export enum AgendaCenterFileKind {
  Agenda = "Agenda",
  Minutes = "Minutes",
}

export function buildAgendaCenterPageUrl(base: string): string {
  return `${base}/AgendaCenter`;
}

export function buildAgendaCenterYearListUrl(base: string): string {
  return `${base}/AgendaCenter/UpdateCategoryList`;
}

export function buildAgendaCenterYearListForm(year: number, categoryId: number): string {
  return (
    `year=${String(year)}&catID=${String(categoryId)}` +
    "&startDate=&endDate=&term=&prevVersionScreen=false"
  );
}

export function buildAgendaCenterFileUrl(base: string, kind: AgendaCenterFileKind, fileKey: string): string {
  return `${base}/AgendaCenter/ViewFile/${kind}/${fileKey}`;
}

export function buildAgendaCenterOutlineUrl(base: string, fileKey: string): string {
  return `${buildAgendaCenterFileUrl(base, AgendaCenterFileKind.Agenda, fileKey)}?html=true`;
}
