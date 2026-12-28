import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { requireMatchGroup } from "@councilalerts/shared";

export function folderDocumentKey(source: string): string {
  const url = new URL(source);
  const id = url.searchParams.get("id");
  if (!/\/DocView\.aspx$/i.test(url.pathname) || !url.searchParams.get("repo") || id === null || !/^\d+$/.test(id)) {
    return source;
  }
  if (url.searchParams.get("dbid") === "0") {
    url.searchParams.delete("dbid");
  }
  url.searchParams.sort();
  return url.toString();
}

function itemKey(value: string): string {
  return value.trim().replace(/\.$/, "").toUpperCase().split(".").map((part) => part.replace(/^0+(?=\d)/, "")).join(".");
}

export function folderDocumentOwner(name: string, items: readonly ParsedAgendaItem[], linkedOwner: number): number {
  const prefix = /^(\d+(?:\.\d+)*[a-z]?)[.]?\s+/i.exec(name);
  if (prefix === null) {
    return linkedOwner;
  }
  const key = itemKey(requireMatchGroup(prefix, 1));
  const matches = items.flatMap((item, index) => itemKey(item.number) === key ? [index] : []);
  if (matches.length > 1) {
    throw new Error(`LASERFICHE_FOLDER_ITEM_AMBIGUOUS: ${name}`);
  }
  return matches[0] ?? linkedOwner;
}
