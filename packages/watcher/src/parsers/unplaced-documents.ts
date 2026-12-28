import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";

export function unplacedDocuments(
  items: readonly ParsedAgendaItem[],
  documents: readonly ParsedAttachment[],
): readonly string[] {
  const held = new Set(items.flatMap((item) => item.attachments.map((attachment) => attachment.url)));
  return Object.freeze(documents.filter((document) => !held.has(document.url)).map((document) => document.title));
}
