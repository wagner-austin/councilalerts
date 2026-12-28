import type { Cheerio, CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { OPEN_DOWNLOAD_ACCESS, buildEScribeFileUrl } from "@councilalerts/civic-sources";
import type { ParsedAttachment } from "@councilalerts/civic-sources";
import { requireMatchGroup } from "@councilalerts/shared";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import { cleanText } from "../html-dom.js";

const DOCUMENT_ID = /[?&]documentid=(\d+)(?:&|$)/i;

export const FILE_LINKS = 'a[href*="documentid=" i]';

export function attachmentsOf(
  $: CheerioAPI,
  links: Cheerio<Element>,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAttachment[] {
  const byId = new Map<number, ParsedAttachment>();
  for (const link of links.toArray()) {

    const href = String($(link).attr("href"));
    const match = DOCUMENT_ID.exec(href);
    if (match === null) {
      throw new Error(`ESCRIBE_AGENDA_MALFORMED: file link "${href}" carries no numeric DocumentId`);
    }
    const documentId = Number(requireMatchGroup(match, 1));
    if (!byId.has(documentId)) {
      const url = buildEScribeFileUrl(base, documentId);
      const title = cleanText($(link));
      byId.set(documentId, classifyFile({
        url,
        classificationUrl: url,
        title,
        pages: null,
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      }));
    }
  }
  return [...byId.values()];
}
