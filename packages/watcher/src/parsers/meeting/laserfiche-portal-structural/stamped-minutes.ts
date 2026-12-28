import { normaliseNumber } from "@councilalerts/civic-sources";
import { packetStampItem } from "../../../clients/laserfiche-portal/packet-stamp.js";
import type { LaserficheMeetingDocument } from "../../../clients/laserfiche-portal/meetings.js";
import type { LaserfichePortalClient } from "../../../clients/laserfiche-portal/client.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";

export interface StampedRecord {

  readonly record: LaserficheMeetingDocument;

  readonly item: string;
}

export interface MinutesRecords {

  readonly minutes: LaserficheMeetingDocument | undefined;

  readonly stamped: readonly StampedRecord[];

  readonly firstPage: string | null;
}

export async function readMinutesRecords(
  client: LaserfichePortalClient,
  records: readonly LaserficheMeetingDocument[],
): Promise<MinutesRecords> {
  const [first, second] = records;
  if (second === undefined) {
    return { minutes: first, stamped: [], firstPage: null };
  }
  const stamped: StampedRecord[] = [];
  for (const record of records) {
    const firstPage = await client.readFirstPage(record.document.entry);
    const item = packetStampItem(firstPage);
    if (item === null) {
      return { minutes: record, stamped, firstPage };
    }
    stamped.push({ record, item });
  }
  return { minutes: undefined, stamped, firstPage: null };
}

export function placeStampedRecords(
  items: readonly ParsedAgendaItem[],
  stamped: readonly { readonly item: string; readonly attachment: ParsedAttachment }[],
): { readonly items: readonly ParsedAgendaItem[]; readonly unplaced: readonly ParsedAttachment[] } {
  const placed = new Map<number, ParsedAttachment[]>();
  const unplaced: ParsedAttachment[] = [];
  for (const s of stamped) {
    const at = items.findIndex((item) => normaliseNumber(item.number) === normaliseNumber(s.item));
    if (at === -1) {
      unplaced.push(s.attachment);
    } else {
      placed.set(at, [...(placed.get(at) ?? []), s.attachment]);
    }
  }
  return {
    items: items.map((item, at) => {
      const own = placed.get(at);
      return own === undefined ? item : { ...item, attachments: [...item.attachments, ...own] };
    }),
    unplaced,
  };
}
