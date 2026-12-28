import { normaliseNumber, OTHER_DOCUMENTS_ITEM, type ParsedAgendaItem } from "@councilalerts/civic-sources";
import { type MeetingPlatform } from "@councilalerts/shared";
import type {
  DbClient,
} from "../../_test_hooks.js";
import type {
  MtgAgendaItem,
} from "../../types/mtg-agenda-item.js";
import type {
  MtgAttachment,
} from "../../types/mtg-attachment.js";
import {
  insertMtgAgendaItem,
} from "../insert-agenda-item.js";
import {
  insertMtgAttachment,
} from "../insert-attachment.js";
import type {
  _MutableCounts,
} from "./compare.js";
import {
  _agendaItemFieldsEqual,
  _attachmentFieldsEqual,
  _matchAgendaItems,
  _withOccurrenceKey,
} from "./compare.js";
import { fileKey, foreignHomes, holds, type ItemHome } from "./foreign.js";
import {
  getMtgAgendaItemsForMeeting,
  getMtgAttachmentsForAgendaItem,
  storedAttachmentKind,
} from "./reads.js";
import type {
  ReconcileMeetingCascadeParams,
  ReconcileMeetingCascadeResult,
} from "./types.js";
import {
  deleteMtgAgendaItem,
  deleteMtgAttachment,
  placeMtgAttachment,
  updateMtgAgendaItem,
  updateMtgAttachment,
} from "./updates.js";

function isProtected(
  row: MtgAttachment,
  platform: MeetingPlatform,
  protectedNoticeUrls: ReadonlySet<string> | undefined,
): boolean {
  return (
    !holds(row, platform, true) ||
    (protectedNoticeUrls !== undefined && protectedNoticeUrls.has(row.url))
  );
}

interface AttachmentWriter {
  (itemId: number, parsed: ParsedAgendaItem["attachments"][number]): Promise<void>;
}

function attachmentWriter(
  client: DbClient,
  platform: MeetingPlatform,
  foreign: ReadonlyMap<string, readonly MtgAttachment[]>,
  taken: Set<number>,
  counts: _MutableCounts,
): AttachmentWriter {
  return async (itemId, parsed) => {
    const rows = foreign.get(fileKey(parsed.url, parsed.pages));
    const row = rows === undefined ? undefined : rows.find((r) => !taken.has(r.id));
    if (row === undefined) {
      await insertMtgAttachment(client, {
        agendaItemId: itemId,
        url: parsed.url,
        title: parsed.title,
        attachmentType: parsed.attachmentType,
        content: parsed.content,
        vaultDocId: parsed.vaultDocId,
        pages: parsed.pages,
        writtenBy: platform,
      });
      counts.attachmentsInserted += 1;
      return;
    }
    taken.add(row.id);
    const placed = await placeMtgAttachment(client, row.id, itemId, platform);
    const kind = await storedAttachmentKind(client, parsed.attachmentType, placed);
    if (!_attachmentFieldsEqual({ ...parsed, attachmentType: kind }, placed)) {
      await updateMtgAttachment(client, {
        attachmentId: row.id,
        url: parsed.url,
        title: parsed.title,
        attachmentType: parsed.attachmentType,
        content: parsed.content,
        pages: parsed.pages,
      });
    }
    counts.attachmentsUpdated += 1;
  };
}

async function _reconcileItemAttachments(
  client: DbClient,
  dbItemId: number,
  parsedAttachments: ParsedAgendaItem["attachments"],
  dbAttachments: readonly MtgAttachment[],
  write: AttachmentWriter,
  counts: _MutableCounts,
): Promise<void> {
  const dbByKey = new Map<string, MtgAttachment>();
  for (const pair of _withOccurrenceKey(dbAttachments, (a) => a.title)) {
    dbByKey.set(pair.key, pair.entry);
  }
  const matchedDbIds = new Set<number>();
  for (const pair of _withOccurrenceKey(parsedAttachments, (a) => a.title)) {
    const parsed = pair.entry;
    const match = dbByKey.get(pair.key);
    if (match === undefined) {
      await write(dbItemId, parsed);
      continue;
    }
    matchedDbIds.add(match.id);
    const kind = await storedAttachmentKind(client, parsed.attachmentType, match);
    if (!_attachmentFieldsEqual({ ...parsed, attachmentType: kind }, match)) {
      await updateMtgAttachment(client, {
        attachmentId: match.id,
        url: parsed.url,
        title: parsed.title,
        attachmentType: parsed.attachmentType,
        content: parsed.content,
        pages: parsed.pages,
      });
      counts.attachmentsUpdated += 1;
    }
  }
  for (const dbAtt of dbAttachments) {
    if (matchedDbIds.has(dbAtt.id)) {
      continue;
    }
    await deleteMtgAttachment(client, dbAtt.id);
    counts.attachmentsDeleted += 1;
  }
}

export async function reconcileMeetingCascade(
  client: DbClient,
  params: ReconcileMeetingCascadeParams,
): Promise<ReconcileMeetingCascadeResult> {
  const counts: _MutableCounts = {
    itemsInserted: 0,
    itemsUpdated: 0,
    itemsDeleted: 0,
    attachmentsInserted: 0,
    attachmentsUpdated: 0,
    attachmentsDeleted: 0,
  };

  const dbItems = await getMtgAgendaItemsForMeeting(client, params.meetingId);
  const dbItemAttachments: { readonly item: MtgAgendaItem; readonly attachments: readonly MtgAttachment[] }[] = [];
  for (const item of dbItems) {
    const attachments = await getMtgAttachmentsForAgendaItem(client, item.id);
    dbItemAttachments.push(Object.freeze({ item, attachments }));
  }
  const platform = params.writtenBy;
  const protectedNoticeUrls = params.protectedNoticeUrls;
  const foreign = new Map<string, MtgAttachment[]>();
  for (const { attachments } of dbItemAttachments) {
    for (const row of attachments) {
      if (isProtected(row, platform, protectedNoticeUrls)) {
        const key = fileKey(row.url, row.pages);
        const rows = foreign.get(key);
        if (rows === undefined) {
          foreign.set(key, [row]);
        } else {
          rows.push(row);
        }
      }
    }
  }
  const taken = new Set<number>();
  const write = attachmentWriter(client, platform, foreign, taken, counts);

  const parsedItems = params.parsedItems.map((item, position) => Object.freeze({ item, position }));
  const matches = _matchAgendaItems(parsedItems, dbItemAttachments);
  const matchedDbItemIds = new Set<number>();
  const homes: ItemHome[] = [];
  for (const { item: parsed, position } of parsedItems) {
    const match = matches.get(position);
    if (match === undefined) {
      const inserted = await insertMtgAgendaItem(client, {
        meetingId: params.meetingId,
        number: parsed.number,
        title: parsed.title,
        section: parsed.section,
        action: parsed.action,
        description: parsed.description,
        position,
      });
      counts.itemsInserted += 1;
      homes.push({ id: inserted.id, number: parsed.number });
      for (const attachment of parsed.attachments) {
        await write(inserted.id, attachment);
      }
      continue;
    }
    matchedDbItemIds.add(match.item.id);
    homes.push({ id: match.item.id, number: parsed.number });
    if (!_agendaItemFieldsEqual(parsed, position, match.item)) {
      await updateMtgAgendaItem(client, {
        agendaItemId: match.item.id,
        number: parsed.number,
        title: parsed.title,
        section: parsed.section,
        action: parsed.action,
        description: parsed.description,
        position,
      });
      counts.itemsUpdated += 1;
    }
    await _reconcileItemAttachments(
      client,
      match.item.id,
      parsed.attachments,
      match.attachments.filter((row) => !isProtected(row, platform, protectedNoticeUrls)),
      write,
      counts,
    );
  }

  const left = dbItemAttachments
    .filter((tuple) => !matchedDbItemIds.has(tuple.item.id))
    .map((tuple) => ({
      ...tuple,
      foreign: tuple.attachments.filter(
        (row) => isProtected(row, platform, protectedNoticeUrls) && !taken.has(row.id),
      ),
    }));
  const other = normaliseNumber(OTHER_DOCUMENTS_ITEM);
  const kept = homes.some((home) => normaliseNumber(home.number) === other)
    ? undefined
    : left.find((tuple) => normaliseNumber(tuple.item.number) === other && tuple.foreign.length > 0);
  const place = foreignHomes(
    client,
    params.meetingId,
    kept === undefined ? homes : [...homes, { id: kept.item.id, number: kept.item.number }],
    parsedItems.length,
  );
  for (const tuple of left) {
    if (tuple === kept) {

      if (tuple.item.position !== parsedItems.length) {
        await updateMtgAgendaItem(client, {
          agendaItemId: tuple.item.id,
          number: tuple.item.number,
          title: tuple.item.title,
          section: tuple.item.section,
          action: tuple.item.action,
          description: tuple.item.description,
          position: parsedItems.length,
        });
        counts.itemsUpdated += 1;
      }
      for (const row of tuple.attachments.filter((r) => !isProtected(r, platform, protectedNoticeUrls))) {
        await deleteMtgAttachment(client, row.id);
        counts.attachmentsDeleted += 1;
      }
      continue;
    }
    for (const row of tuple.foreign) {
      await placeMtgAttachment(client, row.id, await place(tuple.item.number), row.writtenBy);
      counts.attachmentsUpdated += 1;
    }
    counts.attachmentsDeleted += tuple.attachments.filter((r) => !isProtected(r, platform, protectedNoticeUrls)).length;
    await deleteMtgAgendaItem(client, tuple.item.id);
    counts.itemsDeleted += 1;
  }
  return Object.freeze({
    itemsInserted: counts.itemsInserted,
    itemsUpdated: counts.itemsUpdated,
    itemsDeleted: counts.itemsDeleted,
    attachmentsInserted: counts.attachmentsInserted,
    attachmentsUpdated: counts.attachmentsUpdated,
    attachmentsDeleted: counts.attachmentsDeleted,
  });
}
