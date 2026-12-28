import {
  isRecord,
  requireBoolean,
  requireNullableNumber,
  requireNullableString,
  requireNumber,
  requireString,
} from "@councilalerts/shared";
import type {
  LegistarEvent,
  LegistarEventItem,
  LegistarMatter,
  LegistarMatterAttachment,
  LegistarMatterText,
  LegistarMatterVersion,
} from "./types.js";

function decodeNullableSqlBitBoolean(
  raw: unknown,
  field: string,
): boolean | null {
  if (raw === null) return null;
  if (typeof raw === "boolean") return raw;
  if (raw === 0) return false;
  if (raw === 1) return true;
  throw new Error(
    `${field} must be null, 0, 1, true, or false; got ${JSON.stringify(raw)}`,
  );
}

export function decodeLegistarEvent(raw: unknown): LegistarEvent {
  if (!isRecord(raw)) {
    throw new Error("Legistar Event entry must be an object");
  }
  return {
    eventId: requireNumber(raw["EventId"], "Event.EventId"),
    bodyId: requireNumber(raw["EventBodyId"], "Event.EventBodyId"),
    bodyName: requireString(raw["EventBodyName"], "Event.EventBodyName"),
    eventDate: requireString(raw["EventDate"], "Event.EventDate"),
    eventTime: requireNullableString(raw["EventTime"], "Event.EventTime"),
    eventLocation: requireNullableString(raw["EventLocation"], "Event.EventLocation"),
    agendaFile: requireNullableString(raw["EventAgendaFile"], "Event.EventAgendaFile"),
    minutesFile: requireNullableString(raw["EventMinutesFile"], "Event.EventMinutesFile"),
    media: requireNullableString(raw["EventMedia"], "Event.EventMedia"),
    inSiteUrl: requireString(raw["EventInSiteURL"], "Event.EventInSiteURL"),
    comment: requireNullableString(raw["EventComment"], "Event.EventComment"),
    agendaStatusName: requireNullableString(
      raw["EventAgendaStatusName"],
      "Event.EventAgendaStatusName",
    ),
    agendaLastPublishedUtc: requireNullableString(
      raw["EventAgendaLastPublishedUTC"],
      "Event.EventAgendaLastPublishedUTC",
    ),
  };
}

export function decodeLegistarEventItem(raw: unknown): LegistarEventItem {
  if (!isRecord(raw)) {
    throw new Error("Legistar EventItem entry must be an object");
  }
  return {
    eventItemId: requireNumber(raw["EventItemId"], "EventItem.EventItemId"),
    agendaSequence: requireNullableNumber(
      raw["EventItemAgendaSequence"],
      "EventItem.EventItemAgendaSequence",
    ),
    minutesSequence: requireNullableNumber(
      raw["EventItemMinutesSequence"],
      "EventItem.EventItemMinutesSequence",
    ),
    agendaNumber: requireNullableString(
      raw["EventItemAgendaNumber"],
      "EventItem.EventItemAgendaNumber",
    ),
    title: requireNullableString(raw["EventItemTitle"], "EventItem.EventItemTitle"),
    matterId: requireNullableNumber(raw["EventItemMatterId"], "EventItem.EventItemMatterId"),
    matterFile: requireNullableString(raw["EventItemMatterFile"], "EventItem.EventItemMatterFile"),
    passed: decodeNullableSqlBitBoolean(
      raw["EventItemPassedFlag"],
      "EventItem.EventItemPassedFlag",
    ),
    actionName: requireNullableString(
      raw["EventItemActionName"],
      "EventItem.EventItemActionName",
    ),
  };
}

export function decodeLegistarMatter(raw: unknown): LegistarMatter {
  if (!isRecord(raw)) {
    throw new Error("Legistar Matter entry must be an object");
  }
  return {
    matterId: requireNumber(raw["MatterId"], "Matter.MatterId"),
    bodyId: requireNumber(raw["MatterBodyId"], "Matter.MatterBodyId"),
    file: requireNullableString(raw["MatterFile"], "Matter.MatterFile"),
    title: requireNullableString(raw["MatterTitle"], "Matter.MatterTitle"),
    typeName: requireNullableString(raw["MatterTypeName"], "Matter.MatterTypeName"),
    introDate: requireNullableString(
      raw["MatterIntroDate"],
      "Matter.MatterIntroDate",
    ),
  };
}

export function decodeLegistarMatterAttachment(
  raw: unknown,
): LegistarMatterAttachment {
  if (!isRecord(raw)) {
    throw new Error("Legistar MatterAttachment entry must be an object");
  }
  return {
    attachmentId: requireNumber(
      raw["MatterAttachmentId"],
      "MatterAttachment.MatterAttachmentId",
    ),
    name: requireString(
      raw["MatterAttachmentName"],
      "MatterAttachment.MatterAttachmentName",
    ),
    hyperlink: requireString(
      raw["MatterAttachmentHyperlink"],
      "MatterAttachment.MatterAttachmentHyperlink",
    ),
    isHyperlink: requireBoolean(
      raw["MatterAttachmentIsHyperlink"],
      "MatterAttachment.MatterAttachmentIsHyperlink",
    ),
  };
}

export function decodeLegistarMatterVersion(raw: unknown): LegistarMatterVersion {
  if (!isRecord(raw)) {
    throw new Error("Legistar MatterVersion entry must be an object");
  }
  return {
    key: requireString(raw["Key"], "MatterVersion.Key"),
    value: requireString(raw["Value"], "MatterVersion.Value"),
  };
}

export function decodeLegistarMatterText(body: string): LegistarMatterText {
  const raw: unknown = JSON.parse(body);
  if (!isRecord(raw)) {
    throw new Error("Legistar MatterText must be an object");
  }
  return {
    textId: requireNumber(raw["MatterTextId"], "MatterText.MatterTextId"),
    plain: requireNullableString(raw["MatterTextPlain"], "MatterText.MatterTextPlain"),
    rtf: requireNullableString(raw["MatterTextRtf"], "MatterText.MatterTextRtf"),
  };
}

export function decodeLegistarArray<T>(
  body: string,
  decode: (raw: unknown) => T,
  what: string,
): readonly T[] {
  const parsed: unknown = JSON.parse(body);
  if (!Array.isArray(parsed)) {
    throw new Error(`Legistar ${what} response must be a JSON array`);
  }
  return Object.freeze(parsed.map((entry) => decode(entry)));
}
