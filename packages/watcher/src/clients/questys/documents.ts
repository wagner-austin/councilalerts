import { freshAttachment, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { classifyAttachment } from "../../parsers/meeting/attachment-kind.js";
import { loadHtml, cleanText } from "../html-dom.js";
import type { ParsedAttachment } from "@councilalerts/civic-sources";
import { requireString } from "@councilalerts/shared";

const QUESTYS_FILE = /^(\d+)\/[^/]*\1(?:\.\d+)?\.\w+$/;

export function parseQuestysDocuments(
  html: string,
  documentsUrl: string,
): readonly ParsedAttachment[] {
  const $ = loadHtml(html);
  return Object.freeze(
    $("a[href]")
      .toArray()
      .flatMap((anchor) => {
        const href = requireString($(anchor).attr("href"), "Questys document href");
        return QUESTYS_FILE.test(href) ? [{ anchor, href }] : [];
      })
      .map(({ anchor, href }) => {
        const url = new URL(href, documentsUrl).href;
        const title = cleanText($(anchor));
        return freshAttachment({
          url,
          title,
          attachmentType: classifyAttachment(title, new URL(url).pathname),

          downloadAccess: OPEN_DOWNLOAD_ACCESS,
        });
      }),
  );
}
