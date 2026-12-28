import { normaliseNumber, OTHER_DOCUMENTS_ITEM, type PageSpan } from "@councilalerts/civic-sources";
import { type MeetingPlatform } from "@councilalerts/shared";

import type { DbClient } from "../../_test_hooks.js";
import type { MtgAttachment } from "../../types/mtg-attachment.js";
import { insertMtgAgendaItem } from "../insert-agenda-item.js";

export function fileKey(url: string, pages: PageSpan | null): string {
  return pages === null ? url : `${url}#${String(pages.first)}-${String(pages.last)}`;
}

export function holds(row: MtgAttachment, platform: MeetingPlatform, owner: boolean): boolean {
  return row.writtenBy === platform || (owner && row.writtenBy === null);
}

export interface ItemHome {
  readonly id: number;
  readonly number: string;
}

export function foreignHomes(
  client: DbClient,
  meetingId: number,
  items: readonly ItemHome[],
  nextPosition: number,
): (number: string) => Promise<number> {
  const byNumber = new Map<string, number>();
  for (const item of items) {
    const key = normaliseNumber(item.number);
    if (key !== "" && !byNumber.has(key)) {
      byNumber.set(key, item.id);
    }
  }
  let other = byNumber.get(normaliseNumber(OTHER_DOCUMENTS_ITEM));
  return async (number: string): Promise<number> => {
    const home = byNumber.get(normaliseNumber(number));
    if (home !== undefined) {
      return home;
    }
    if (other === undefined) {
      const inserted = await insertMtgAgendaItem(client, {
        meetingId,
        number: OTHER_DOCUMENTS_ITEM,
        title: OTHER_DOCUMENTS_ITEM,
        section: null,
        action: null,
        description: null,
        position: nextPosition,
      });
      other = inserted.id;
    }
    return other;
  };
}
