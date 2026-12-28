import { finalizeParsedMeeting, pageSpanSuffix } from "@councilalerts/civic-sources";
import type { ParsedAttachment, ParsedMeeting } from "@councilalerts/civic-sources";
import { createStructuredLogger } from "@councilalerts/shared";
import { additionalDocumentsItems } from "../additional-documents.js";
import type { ListedPlatformFiles, PlatformPolicy } from "./platform-adapter.js";

const log = createStructuredLogger("watcher");

function extractionKey(file: ParsedAttachment): string {
  return `${file.url}${pageSpanSuffix(file.pages)}`;
}

export function completeListedFiles(meeting: ParsedMeeting, inventory: ListedPlatformFiles, policy: PlatformPolicy): ParsedMeeting {
  const identity = { jurisdiction: meeting.jurisdiction, body: meeting.bodySlug, keys: meeting.platformKeys };
  if (inventory.kind === "failed") {
    const refusal = `${inventory.reason}: ${inventory.sourceUrl ?? meeting.name}`;
    log("warn", `[platform-runner] file inventory fault ${JSON.stringify({ ...identity, ...inventory })}`);
    return finalizeParsedMeeting({ ...meeting, unplacedDocuments: null, unservedDocuments: [...meeting.unservedDocuments, refusal] });
  }
  for (const omission of inventory.omissions) {
    log("info", `[platform-runner] file omission ${JSON.stringify({ ...identity, ...omission })}`);
  }
  const held = new Set(meeting.agendaItems.flatMap((item) => item.attachments.map(extractionKey)));
  if (meeting.agendaExtractUrl !== null) held.add(meeting.agendaExtractUrl);
  if (meeting.minutesUrl !== null) held.add(meeting.minutesUrl);
  const added: ParsedAttachment[] = [];
  for (const listed of inventory.files) {
    const file = listed.kind === "raw" ? policy.attachment(listed.file) : listed.file;
    const key = extractionKey(file);
    if (!held.has(key)) {
      added.push(file);
      held.add(key);
    }
  }
  log("info", `[platform-runner] file inventory ${JSON.stringify({ ...identity, examined: inventory.files.length, added: added.map((file) => ({ title: file.title, key: extractionKey(file) })) })}`);
  if (added.length === 0) return meeting;
  return finalizeParsedMeeting({ ...meeting, agendaItems: [...meeting.agendaItems, ...additionalDocumentsItems(added)] });
}
