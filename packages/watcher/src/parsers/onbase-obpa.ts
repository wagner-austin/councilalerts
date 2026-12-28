import { createRealOnBaseClient } from "../clients/onbase/factory.js";
import {
  makeHeadersDownloadAccess,
  parseOnBaseObpaSourceConfig,
} from "@councilalerts/civic-sources";
import { STEALTH_USER_AGENT } from "@councilalerts/shared";
import { obpaDownloadUrl, obpaPrintedDate, sweepObpaArchive } from "./obpa-archive.js";
import type { ItemsParserFn, ParsedItem } from "./registry.js";

const DATE_REGEX =
  /MEETING(?:\s+DATE)?[:\s]+(\d{1,2})\/(\d{1,2})\/(\d{4})/i;

const ORDINANCE_REGEX = /^ORDINANCE\s+#\s*([A-Z0-9-]+)/i;

function extractOrdinanceNumber(name: string): string {

  if (!ORDINANCE_REGEX.test(name)) return "";
  return name.replace(ORDINANCE_REGEX, "$1");
}

function stableSeenKey(docTypeId: number, name: string): string {
  return `obpa:${String(docTypeId)}:${name}`;
}

export const parseOnBaseObpa: ItemsParserFn = async (
  sourceConfig,
  ctx,
) => {
  const { baseUrl, docTypeId, searchText, jurisdiction, bodySlug, agency } =
    parseOnBaseObpaSourceConfig(sourceConfig);

  const hits = await sweepObpaArchive(
    createRealOnBaseClient(baseUrl, jurisdiction, STEALTH_USER_AGENT, ctx.httpClient),
    { docTypeId, searchText, agency },
    new Date(ctx.nowMs()).getUTCFullYear(),
  );

  const items: ParsedItem[] = [];
  for (const { documentId, name, summary } of hits) {
    const meetingDate = obpaPrintedDate(DATE_REGEX, name);
    const ordinanceNumber = extractOrdinanceNumber(name);

    if (meetingDate.length === 0 && ordinanceNumber.length === 0) continue;
    const metadata: Record<string, string> = meetingDate.length > 0
      ? { jurisdiction, bodySlug, meetingDate }
      : {
        jurisdiction,
        bodySlug,
        ordinanceNumber,
        ...(summary.length > 0 ? { title: summary } : {}),
      };
    const key = stableSeenKey(docTypeId, name);
    items.push(Object.freeze({
      key,

      dedupKey: key,
      title: name,
      url: obpaDownloadUrl(baseUrl, documentId),

      publishedAt: meetingDate,
      metadata: Object.freeze(metadata),

      downloadAccess: makeHeadersDownloadAccess({
        "User-Agent": STEALTH_USER_AGENT,
      }),
    }));
  }
  return Object.freeze(items);
};
