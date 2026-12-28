import {
  AgendaStatus,
  getFirstMtgAgendaItemIdForMeeting,
  getSameDayNoticeAttachTarget,
  insertMtgAgendaItem,
  insertMtgAttachment,
  lockPrimaryElectionForBodyBySlug,
  updateAgendaStatus,
  type DbClient,
} from "@councilalerts/db";
import {
  AttachmentKind,
  isNoticePosting,
  isProceduralNoticeMeeting,
  type ParsedMeeting,
} from "@councilalerts/civic-sources";
import { knownPlatformKeyMember } from "@councilalerts/shared";
import { meetingIdentityKey } from "./fingerprint.js";

export function groupKeyForMeeting(meeting: ParsedMeeting): string {
  return `${meeting.jurisdiction}\n${meeting.bodySlug}\n${meeting.date}`;
}

export function noticeAttachmentUrl(notice: ParsedMeeting): string | null {
  const url: string | null =
    notice.agendaExtractUrl !== null
      ? notice.agendaExtractUrl
      : notice.agendaUrl;
  return url !== null && url.length > 0 ? url : null;
}

export interface ListedNoticesIndex {
  readonly listedNotices: readonly ParsedMeeting[];
  readonly protectedNoticeUrlsByGroup: ReadonlyMap<string, ReadonlySet<string>>;
}

export function collectListedNotices(
  meetings: readonly ParsedMeeting[],
): ListedNoticesIndex {
  const listedNotices: ParsedMeeting[] = [];
  const urls = new Map<string, Set<string>>();
  for (const m of meetings) {
    if (m.scheduled || !isProceduralNoticeMeeting(m.name, m.agendaItems.length)) {
      continue;
    }
    listedNotices.push(m);
    const url = noticeAttachmentUrl(m);
    if (url !== null) {
      const key = groupKeyForMeeting(m);
      const urlSet = urls.get(key);
      if (urlSet === undefined) {
        urls.set(key, new Set([url]));
      } else {
        urlSet.add(url);
      }
    }
  }
  return Object.freeze({
    listedNotices: Object.freeze(listedNotices),
    protectedNoticeUrlsByGroup: urls,
  });
}

function formatNoticeKey(notice: ParsedMeeting): string {
  if (notice.platformKeys.length > 0) {
    return notice.platformKeys
      .map((pk) => knownPlatformKeyMember(pk.keyType, pk.keyValue))
      .join("|");
  }
  return meetingIdentityKey(notice);
}

export type AttachProceduralNoticeResult =
  | {
    readonly kind: "attached";
    readonly agendaItemsInserted: number;
    readonly attachmentsInserted: number;
  }
  | { readonly kind: "already-held" }
  | { readonly kind: "no-url" }
  | {
    readonly kind: "settled-posting";
    readonly date: string;
    readonly key: string;
    readonly name: string;
  }
  | {
    readonly kind: "unresolved-revision";
    readonly message: string;
  };

export async function attachProceduralNotice(
  client: DbClient,
  tenantId: string,
  notice: ParsedMeeting,
): Promise<AttachProceduralNoticeResult> {
  const url = noticeAttachmentUrl(notice);
  if (url === null) {
    return { kind: "no-url" };
  }
  const bodyId = await lockPrimaryElectionForBodyBySlug(
    client,
    tenantId,
    notice.jurisdiction,
    notice.bodySlug,
  );
  const target = await getSameDayNoticeAttachTarget(client, {
    tenantId,
    bodyId,
    date: notice.date,
    url,
  });
  if (target.alreadyHeld) {
    return { kind: "already-held" };
  }
  if (target.primaryMeetingId === null) {
    const key = formatNoticeKey(notice);
    if (isNoticePosting(notice.name)) {
      return {
        kind: "settled-posting",
        date: notice.date,
        key,
        name: notice.name,
      };
    }
    return {
      kind: "unresolved-revision",
      message:
        `UNRESOLVED_PROCEDURAL_NOTICE: no stored meeting for ${notice.jurisdiction}.${notice.bodySlug} ` +
        `on ${notice.date} for "${notice.name}" (key=${key}, url=${url})`,
    };
  }
  const firstItemId = await getFirstMtgAgendaItemIdForMeeting(
    client,
    target.primaryMeetingId,
  );
  let targetItemId: number;
  let agendaItemsInserted = 0;
  if (firstItemId !== null) {
    targetItemId = firstItemId;
  } else {
    const insertedItem = await insertMtgAgendaItem(client, {
      meetingId: target.primaryMeetingId,
      number: "0",
      title: "Procedural Notices",
      section: null,
      action: null,
      description: null,
      position: 0,
    });
    await updateAgendaStatus(client, {
      tenantId,
      meetingId: target.primaryMeetingId,
      agendaStatus: AgendaStatus.Parsed,
    });
    targetItemId = insertedItem.id;
    agendaItemsInserted = 1;
  }
  await insertMtgAttachment(client, {
    agendaItemId: targetItemId,
    url,
    title: notice.name,
    attachmentType: AttachmentKind.Other,
    content: null,
    vaultDocId: null,
    pages: null,
    writtenBy: notice.platform,
  });
  return {
    kind: "attached",
    agendaItemsInserted,
    attachmentsInserted: 1,
  };
}
