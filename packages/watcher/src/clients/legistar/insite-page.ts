import { requireString } from "@councilalerts/shared";

import { loadHtml, cleanText } from "../html-dom.js";
import type { LegistarInSitePage, LegistarMeetingFile } from "./types.js";
import { resolveSiteUrl } from "../site-url.js";

const MEETING_FILE_ANCHORS = "a[id^='ctl00_ContentPlaceHolder1_hypExtra'][href]";

const ITEM_FILE_ANCHORS = "a[id$='_hypFile']";

export function readInSiteMeetingPage(html: string, inSiteUrl: string): LegistarInSitePage {
  const $ = loadHtml(html);
  const origin = new URL(inSiteUrl).origin;
  const meetingFiles = $(MEETING_FILE_ANCHORS)
    .toArray()
    .map((anchor): LegistarMeetingFile => {
      const href = requireString($(anchor).attr("href"), "InSite meeting file href");
      const params = new URL(resolveSiteUrl(origin, href)).searchParams;
      const view = requireString(params.get("M"), `InSite meeting file M in ${href}`);
      const id = requireString(params.get("ID"), `InSite meeting file ID in ${href}`);
      const guid = requireString(params.get("GUID"), `InSite meeting file GUID in ${href}`);
      const label = cleanText($(anchor));
      if (label.length === 0) {
        throw new Error(`InSite meeting file ${href} on ${inSiteUrl} carries no label`);
      }
      return Object.freeze({ label, url: `${origin}/View.ashx?M=${view}&ID=${id}&GUID=${guid}` });
    });
  const itemFileNumbers = $(ITEM_FILE_ANCHORS)
    .toArray()
    .map((anchor) => $(anchor).text().trim())
    .filter((file) => file.length > 0);
  return Object.freeze({
    meetingFiles: Object.freeze(meetingFiles),
    itemFileNumbers: Object.freeze([...new Set(itemFileNumbers)]),
  });
}
