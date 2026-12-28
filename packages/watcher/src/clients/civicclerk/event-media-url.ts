export function buildCivicClerkEventMediaUrl(apiBase: string, eventId: number): string {
  return `${apiBase}/EventsMedia/${String(eventId)}`;
}
