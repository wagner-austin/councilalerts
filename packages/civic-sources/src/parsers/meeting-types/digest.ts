import { sha256HexOfStrings } from "@councilalerts/shared";
import type {
  ParsedAgendaItem,
} from "./agenda-item.js";
import {
  type ParsedMeeting,
  assertScheduledMeetingInvariants,
} from "./meeting.js";
import type { ScheduledMeetingLinks } from "./scheduled-links.js";
import type { PlatformKey, PlatformKeyType } from "@councilalerts/shared";

import { assertLinkNotBlank } from "../../clients/served-link.js";
import {
  requireNullableNonBlankText,
  requireNullableWallClockTime,
} from "./dates.js";

interface _DigestAttachment {
  readonly u: string;
  readonly t: string;
  readonly k: string;

  readonly p: readonly [number, number] | null;
}

interface _DigestAgendaItem {
  readonly n: string;
  readonly t: string;
  readonly s: string | null;
  readonly a: string | null;
  readonly d: string | null;
  readonly x: readonly _DigestAttachment[];
}

export function computeMeetingContentDigest(
  items: readonly ParsedAgendaItem[],
  unplacedDocuments: readonly string[] | null,
  unservedDocuments: readonly string[],
): string {
  const digestPayload: readonly _DigestAgendaItem[] = items.map((item) => ({
    n: item.number,
    t: item.title,
    s: item.section,
    a: item.action,
    d: item.description,
    x: item.attachments.map((attachment) => ({
      u: attachment.url,
      t: attachment.title,
      k: attachment.attachmentType,
      p: attachment.pages === null ? null : [attachment.pages.first, attachment.pages.last],
    })),
  }));
  const cascade = JSON.stringify(digestPayload);

  const parts = unplacedDocuments === null || unplacedDocuments.length === 0
    ? [cascade]
    : [cascade, JSON.stringify(unplacedDocuments)];
  return sha256HexOfStrings(
    unservedDocuments.length === 0 ? parts : [...parts, `unserved:${JSON.stringify(unservedDocuments)}`],
  );
}

function _assertUrlWellFormed(url: string | null, field: string): void {
  assertLinkNotBlank(url, `finalizeParsedMeeting: ${field}`);
  if (url !== null && url.includes("&amp;")) {
    throw new Error(
      `finalizeParsedMeeting: ${field} contains HTML-entity residue ("&amp;") — ` +
        `the parser captured an href from raw HTML without decoding entities. ` +
        `Decode HTML entities (&amp; -> &) before emitting URLs. URL: ${url}`,
    );
  }
}

export function finalizeParsedMeeting(
  partial: Omit<
    ParsedMeeting,
    | "contentDigest"
    | "videoPassword"
    | "itemsDeferTo"
    | "distinctFrom"
    | "unservedDocuments"
    | "scheduled"
    | "scheduledLinks"
  > & {
    readonly videoPassword?: string;
    readonly itemsDeferTo?: PlatformKeyType | null;
    readonly distinctFrom?: readonly PlatformKey[];
    readonly unservedDocuments?: readonly string[];
    readonly scheduled?: boolean;
    readonly scheduledLinks?: ScheduledMeetingLinks | null;
  },
): ParsedMeeting {
  requireNullableWallClockTime(partial.startTime, "finalizeParsedMeeting: startTime");
  requireNullableNonBlankText(partial.location, "finalizeParsedMeeting: location");
  _assertUrlWellFormed(partial.agendaUrl, "agendaUrl");
  _assertUrlWellFormed(partial.agendaExtractUrl, "agendaExtractUrl");
  _assertUrlWellFormed(partial.minutesUrl, "minutesUrl");
  _assertUrlWellFormed(partial.videoUrl, "videoUrl");
  const rawScheduledLinks = partial.scheduledLinks ?? null;
  if (rawScheduledLinks !== null) {
    _assertUrlWellFormed(rawScheduledLinks.agendaUrl, "scheduledLinks.agendaUrl");
    _assertUrlWellFormed(rawScheduledLinks.videoUrl, "scheduledLinks.videoUrl");
  }
  const scheduledLinks: ScheduledMeetingLinks | null =
    rawScheduledLinks === null
      ? null
      : Object.freeze({
        agendaUrl: rawScheduledLinks.agendaUrl,
        videoUrl: rawScheduledLinks.videoUrl,
      });
  for (const item of partial.agendaItems) {
    for (const attachment of item.attachments) {
      _assertUrlWellFormed(
        attachment.url,
        `agendaItems[number=${item.number}].attachments[title=${attachment.title}].url`,
      );
    }
  }
  const scheduled = partial.scheduled ?? false;
  assertScheduledMeetingInvariants(
    { ...partial, scheduled, scheduledLinks },
    "finalizeParsedMeeting",
  );
  const unservedDocuments = partial.unservedDocuments ?? [];
  return Object.freeze({
    ...partial,
    scheduled,
    scheduledLinks,
    videoPassword: partial.videoPassword ?? "",
    itemsDeferTo: partial.itemsDeferTo ?? null,
    distinctFrom: partial.distinctFrom ?? [],
    unservedDocuments,
    contentDigest: computeMeetingContentDigest(partial.agendaItems, partial.unplacedDocuments, unservedDocuments),
  });
}
