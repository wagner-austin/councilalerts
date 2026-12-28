import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import type { AgendaLinkAgenda } from "../../../clients/agendalink/agenda.js";
import type { AgendaLinkClient } from "../../../clients/agendalink/client.js";
import type { AgendaLinkFile } from "../../../clients/agendalink/files.js";
import type { AgendaLinkMeeting } from "../../../clients/agendalink/listing.js";
import type { ParsedAttachment } from "@councilalerts/civic-sources";
import { createStructuredLogger } from "@councilalerts/shared";
import type { PlatformPolicy } from "../platform-adapter.js";

const log = createStructuredLogger("watcher");

const REPORT_TITLE = "Staff Report";

export function fileAttachment(file: AgendaLinkFile, policy: PlatformPolicy): ParsedAttachment {
  return policy.attachment({
    url: file.url,
    classificationUrl: new URL(file.url).pathname,
    title: file.name,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

function reportAttachment(url: string, policy: PlatformPolicy): ParsedAttachment {
  return policy.attachment({
    url,
    classificationUrl: new URL(url).pathname,
    title: REPORT_TITLE,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

export async function readTopicDocuments(
  client: AgendaLinkClient,
  meeting: AgendaLinkMeeting,
  agenda: AgendaLinkAgenda,
  jurisdiction: string,
  policy: PlatformPolicy,
): Promise<ReadonlyMap<number, readonly ParsedAttachment[]>> {
  const held = new Map<number, readonly ParsedAttachment[]>();
  for (const [index, item] of agenda.items.entries()) {
    if (!agenda.documented.has(item.id)) {
      continue;
    }
    const documents = await client.getTopicDocuments(item.id);
    const attachments = [
      ...(documents.report === null ? [] : [reportAttachment(documents.report, policy)]),
      ...documents.files.map((file) => fileAttachment(file, policy)),
    ];
    if (attachments.length > 0) {
      held.set(index, attachments);
    }
  }
  log(
    "info",
    `agendalink[${jurisdiction}]: ${meeting.date} ${meeting.id} has no packet placing its files; ${String(held.size)} of its ${String(agenda.documented.size)} items with documents of their own hold ${String([...held.values()].reduce((sum, attachments) => sum + attachments.length, 0))}`,
  );
  return held;
}
