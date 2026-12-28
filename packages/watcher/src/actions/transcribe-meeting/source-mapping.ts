import type {
  ParsedItem,
} from "../../parsers/registry.js";

export function _readIsoMeetingDate(item: ParsedItem): string {
  const raw = item.metadata["meetingDate"];
  if (typeof raw !== "string") return "";
  return raw;
}
