import type { CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import {
  OPEN_DOWNLOAD_ACCESS,
  buildPrimeGovAttachmentUrl,
  buildPrimeGovLegacyAttachmentUrl,
  buildPrimeGovReportDocumentUrl,
  buildPrimeGovSectionAttachmentUrl,
} from "@councilalerts/civic-sources";
import type { ParsedAttachment } from "@councilalerts/civic-sources";
import { requireMatchGroup } from "@councilalerts/shared";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import { cleanText } from "../html-dom.js";

const HISTORY_ID = /[?&]historyId=([0-9a-fA-F-]{36})(?:&|$)/;

const LEGACY_ATTACHMENT_ID = /^\/meeting\/attachment\/(\d+)\.pdf(?:\?|$)/;

const REPORT_DOCUMENT_ID = /^\/meeting\/document\/(\d+)\.pdf(?:\?|$)/;

const SECTION_ATTACHMENT_ID = /^\/meetings\/sectionattachment\?id=(\d+)$/;

export const DOWNLOAD_LINKS =
  'a[href*="historyattachment"], a[href^="/meeting/attachment/"], a[href^="/meeting/document/"], ' +
  'a[href^="/meetings/sectionattachment?id="]';

const ATTACHMENT_LINKS =
  '.item_contents a[href*="historyattachment"], .item_contents a[href^="/meeting/attachment/"], ' +
  '.item_contents a[href^="/meeting/document/"]';

export const SECTION_LINKS = DOWNLOAD_LINKS.split(", ")
  .map((link) => `.section_attachments_contents ${link}`)
  .join(", ");

function attachmentUrl(href: string, base: string): string {
  const current = HISTORY_ID.exec(href);
  if (current !== null) {
    return buildPrimeGovAttachmentUrl(base, requireMatchGroup(current, 1));
  }
  const legacy = LEGACY_ATTACHMENT_ID.exec(href);
  if (legacy !== null) {
    return buildPrimeGovLegacyAttachmentUrl(base, Number(requireMatchGroup(legacy, 1)));
  }
  const report = REPORT_DOCUMENT_ID.exec(href);
  if (report !== null) {
    return buildPrimeGovReportDocumentUrl(base, Number(requireMatchGroup(report, 1)));
  }
  const section = SECTION_ATTACHMENT_ID.exec(href);
  if (section !== null) {
    return buildPrimeGovSectionAttachmentUrl(base, Number(requireMatchGroup(section, 1)));
  }
  throw new Error(`PRIMEGOV_AGENDA_MALFORMED: attachment link "${href}" matches no download route`);
}

export function itemAttachments(
  $: CheerioAPI,
  item: Element,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAttachment[] {
  return $(item)
    .find(ATTACHMENT_LINKS)
    .toArray()
    .map((link) => linkAttachment($, link, base, classifyFile));
}

export function linkAttachment(
  $: CheerioAPI,
  link: Element,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): ParsedAttachment {
  const url = attachmentUrl(String($(link).attr("href")), base);
  const title = cleanText($(link));
  return classifyFile({
    url,
    classificationUrl: url,
    title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}
