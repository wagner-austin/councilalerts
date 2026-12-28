import { requireMatchGroup } from "@councilalerts/shared";

const CHUNK_PATTERN = /\/_next\/static\/chunks\/[^"]+\.js/g;

const TOKEN_PATTERN = /Authorization:"Bearer "\.concat\("([^"]+)"\)/;

export function agendaLinkChunkPaths(pageHtml: string): readonly string[] {
  return Object.freeze([...new Set(pageHtml.match(CHUNK_PATTERN) ?? [])]);
}

export function agendaLinkTokenIn(chunk: string): string | undefined {
  const match = TOKEN_PATTERN.exec(chunk);
  return match === null ? undefined : requireMatchGroup(match, 1);
}

export async function discoverAgendaLinkToken(
  pageHtml: string,
  fetchChunk: (path: string) => Promise<string>,
): Promise<string> {
  const paths = agendaLinkChunkPaths(pageHtml);
  for (const path of paths) {
    const token = agendaLinkTokenIn(await fetchChunk(path));
    if (token !== undefined) {
      return token;
    }
  }
  throw new Error(`AGENDALINK_TOKEN_NOT_FOUND: none of the ${String(paths.length)} chunks the engage page names carries the API token`);
}
