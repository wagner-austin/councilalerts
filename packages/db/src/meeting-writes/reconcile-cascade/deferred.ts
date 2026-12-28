import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { MeetingPlatform } from "@councilalerts/shared";

import type { DbClient } from "../../_test_hooks.js";
import type { MtgAttachment } from "../../types/mtg-attachment.js";
import { insertMtgAttachment } from "../insert-attachment.js";
import { _attachmentFieldsEqual } from "./compare.js";
import { fileKey, foreignHomes } from "./foreign.js";
import { getMtgAgendaItemsForMeeting, getMtgAttachmentsForAgendaItem, storedAttachmentKind } from "./reads.js";
import { deleteMtgAttachment, placeMtgAttachment, updateMtgAttachment } from "./updates.js";

interface ReconcileDeferredAttachmentsParams {

  readonly meetingId: number;

  readonly writtenBy: MeetingPlatform;

  readonly parsedItems: readonly ParsedAgendaItem[];

  readonly protectedNoticeUrls?: ReadonlySet<string>;
}

interface ReconcileDeferredAttachmentsResult {

  readonly attachmentsInserted: number;

  readonly attachmentsUpdated: number;

  readonly attachmentsDeleted: number;

  readonly attachmentsSkipped: number;
}

interface RowsByFile {

  take(key: string): MtgAttachment | undefined;
}

function rowsByFile(rows: readonly MtgAttachment[]): RowsByFile {
  const byFile = new Map<string, MtgAttachment[]>();
  for (const row of rows) {
    const key = fileKey(row.url, row.pages);
    const list = byFile.get(key);
    if (list === undefined) {
      byFile.set(key, [row]);
    } else {
      list.push(row);
    }
  }
  return {
    take: (key): MtgAttachment | undefined => {
      const list = byFile.get(key);
      return list === undefined ? undefined : list.shift();
    },
  };
}

export async function reconcileDeferredAttachments(
  client: DbClient,
  params: ReconcileDeferredAttachmentsParams,
): Promise<ReconcileDeferredAttachmentsResult> {
  const items = await getMtgAgendaItemsForMeeting(client, params.meetingId);
  const rows: MtgAttachment[] = [];
  for (const item of items) {
    rows.push(...(await getMtgAttachmentsForAgendaItem(client, item.id)));
  }

  const claimable = rowsByFile([
    ...rows.filter((row) => row.writtenBy === params.writtenBy),
    ...rows.filter((row) => row.writtenBy === null),
  ]);
  const others = new Set(
    rows.filter((row) => row.writtenBy !== null && row.writtenBy !== params.writtenBy).map((row) => fileKey(row.url, row.pages)),
  );
  const home = foreignHomes(
    client,
    params.meetingId,
    items,
    items.reduce((last, item) => Math.max(last, item.position + 1), 0),
  );
  const kept = new Set<number>();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of params.parsedItems) {
    for (const parsed of item.attachments) {
      const key = fileKey(parsed.url, parsed.pages);
      const row = claimable.take(key);
      if (row === undefined && others.has(key)) {
        skipped += 1;
        continue;
      }
      const target = await home(item.number);
      if (row === undefined) {
        await insertMtgAttachment(client, {
          agendaItemId: target,
          url: parsed.url,
          title: parsed.title,
          attachmentType: parsed.attachmentType,
          content: parsed.content,
          vaultDocId: parsed.vaultDocId,
          pages: parsed.pages,
          writtenBy: params.writtenBy,
        });
        inserted += 1;
        continue;
      }
      kept.add(row.id);
      const moves = row.agendaItemId !== target || row.writtenBy !== params.writtenBy;
      const placed = moves ? await placeMtgAttachment(client, row.id, target, params.writtenBy) : row;
      const kind = await storedAttachmentKind(client, parsed.attachmentType, placed);
      const rewrites = !_attachmentFieldsEqual({ ...parsed, attachmentType: kind }, placed);
      if (rewrites) {
        await updateMtgAttachment(client, {
          attachmentId: row.id,
          url: parsed.url,
          title: parsed.title,
          attachmentType: parsed.attachmentType,
          content: parsed.content,
          pages: parsed.pages,
        });
      }
      updated += moves || rewrites ? 1 : 0;
    }
  }
  const protectedNoticeUrls = params.protectedNoticeUrls;
  const dropped = rows.filter(
    (row) =>
      row.writtenBy === params.writtenBy &&
      !kept.has(row.id) &&
      !(protectedNoticeUrls !== undefined && protectedNoticeUrls.has(row.url)),
  );
  for (const row of dropped) {
    await deleteMtgAttachment(client, row.id);
  }
  return Object.freeze({
    attachmentsInserted: inserted,
    attachmentsUpdated: updated,
    attachmentsDeleted: dropped.length,
    attachmentsSkipped: skipped,
  });
}
