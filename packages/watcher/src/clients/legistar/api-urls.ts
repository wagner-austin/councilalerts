import { LEGISTAR_BASE_URL } from "./types.js";

export const LEGISTAR_PAGE_SIZE: number = 1000;

function pageClause(skip: number): string {
  return `&$top=${String(LEGISTAR_PAGE_SIZE)}&$skip=${String(skip)}`;
}

function bodyFilter(field: string, bodyIds: readonly number[]): string {
  if (bodyIds.length === 0) {
    throw new Error(`a Legistar ${field} filter needs at least one BodyId; an empty one would list every body's rows`);
  }
  return bodyIds.map((bodyId) => `${field}+eq+${String(bodyId)}`).join("+or+");
}

export function buildEventsUrl(
  legistarClient: string,
  bodyIds: readonly number[],
  skip: number,
): string {
  return (
    `${LEGISTAR_BASE_URL}/v1/${encodeURIComponent(legistarClient)}/events` +
    `?$filter=${bodyFilter("EventBodyId", bodyIds)}&$orderby=EventDate+desc,EventId+desc` +
    pageClause(skip)
  );
}

export function buildEventItemsUrl(
  legistarClient: string,
  eventId: number,
): string {
  return (
    `${LEGISTAR_BASE_URL}/v1/${encodeURIComponent(legistarClient)}` +
    `/events/${String(eventId)}/eventitems`
  );
}

export function buildMattersOfBodiesUrl(
  legistarClient: string,
  bodyIds: readonly number[],
  skip: number,
  sinceDate?: string,
): string {
  const bodies = bodyFilter("MatterBodyId", bodyIds);
  const filter =
    sinceDate === undefined
      ? bodies
      : `${bodyIds.length > 1 ? `(${bodies})` : bodies}+and+(MatterLastModifiedUtc+ge+datetime'${sinceDate}'+or+MatterAgendaDate+ge+datetime'${sinceDate}')`;
  return (
    `${LEGISTAR_BASE_URL}/v1/${encodeURIComponent(legistarClient)}/matters` +
    `?$filter=${filter}` +
    `&$orderby=MatterIntroDate+desc,MatterId+desc` +
    pageClause(skip)
  );
}

export function buildMatterVersionsUrl(legistarClient: string, matterId: number): string {
  return `${LEGISTAR_BASE_URL}/v1/${encodeURIComponent(legistarClient)}/matters/${String(matterId)}/versions`;
}

export function buildMatterTextUrl(legistarClient: string, matterId: number, textKey: string): string {
  return (
    `${LEGISTAR_BASE_URL}/v1/${encodeURIComponent(legistarClient)}` +
    `/matters/${String(matterId)}/texts/${encodeURIComponent(textKey)}`
  );
}

export function buildMatterAttachmentsUrl(
  legistarClient: string,
  matterId: number,
): string {
  return (
    `${LEGISTAR_BASE_URL}/v1/${encodeURIComponent(legistarClient)}` +
    `/matters/${String(matterId)}/attachments`
  );
}
