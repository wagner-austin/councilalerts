import { requireMatchGroup } from "@councilalerts/shared";

const PACKET_STAMP = /^\s*\d{1,2}\/\d{1,2}\/\d{2}(?:\d{2})?\s+(?:City of Dana Point\s+)?Page:?\s*1\s+Item\s*#\s*0*(\d{1,3})\b/i;

export function packetStampItem(firstPageText: string): string | null {
  const match = PACKET_STAMP.exec(firstPageText);
  return match === null ? null : requireMatchGroup(match, 1);
}
