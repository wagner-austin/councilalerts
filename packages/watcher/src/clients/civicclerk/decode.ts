import {
  requireRecord,
  requireArrayOf,
  requireNumber,
  requireString,
  requireNullableString,
} from "@councilalerts/shared";
import { normalizeMeetingLocation, servedLink } from "@councilalerts/civic-sources";

export interface CivicClerkPublishedFile {

  readonly fileId: number;

  readonly type: string;

  readonly name: string;
}

export interface CivicClerkEvent {

  readonly id: number;

  readonly eventName: string;

  readonly startDateTime: string;

  readonly location: string | null;

  readonly agendaId: number;

  readonly externalMediaUrl: string | null;

  readonly hostedMediaUrl: string | null;

  readonly hostsRecording: boolean;

  readonly publishedFiles: readonly CivicClerkPublishedFile[];
}

export interface CivicClerkEventsPage {

  readonly events: readonly CivicClerkEvent[];

  readonly nextLink: string | null;
}

export interface CivicClerkAttachment {

  readonly id: number;

  readonly fileName: string;

  readonly mediaFileName: string;
}

export interface CivicClerkItemReport {

  readonly id: number;

  readonly name: string;

  readonly written: boolean;

  readonly inPacket: boolean;
}

export interface CivicClerkItemNode {

  readonly id: number;

  readonly name: string;

  readonly outlineNumber: string;

  readonly isSection: boolean;

  readonly attachments: readonly CivicClerkAttachment[];

  readonly reports: readonly CivicClerkItemReport[];

  readonly children: readonly CivicClerkItemNode[];
}

function decodePublishedFile(raw: unknown, field: string): CivicClerkPublishedFile {
  const record = requireRecord(raw, field);
  return {
    fileId: requireNumber(record["fileId"], `${field}.fileId`),
    type: requireString(record["type"], `${field}.type`),
    name: requireString(record["name"], `${field}.name`),
  };
}

function decodeEventLocation(raw: unknown, field: string): string | null {
  if (raw === null) {
    return null;
  }
  const record = requireRecord(raw, field);
  const address1 = normalizeMeetingLocation(requireNullableString(record["address1"], `${field}.address1`));
  const address2 = normalizeMeetingLocation(requireNullableString(record["address2"], `${field}.address2`));
  const city = normalizeMeetingLocation(requireNullableString(record["city"], `${field}.city`));
  const state = normalizeMeetingLocation(requireNullableString(record["state"], `${field}.state`));
  const zipCode = normalizeMeetingLocation(requireNullableString(record["zipCode"], `${field}.zipCode`));
  const region = [state, zipCode].filter((part): part is string => part !== null).join(" ");
  const parts = [address1, address2, city, region === "" ? null : region].filter(
    (part): part is string => part !== null,
  );
  return parts.length === 0 ? null : parts.join(", ");
}

function directHttpUrl(text: string): string | null {
  const link = servedLink(text);
  return link !== null && /^https?:\/\//i.test(link) ? link : null;
}

function decodeEvent(raw: unknown, field: string): CivicClerkEvent {
  const record = requireRecord(raw, field);
  const mediaSourcePath = requireString(record["mediaSourcePath"], `${field}.mediaSourcePath`).trim();
  const mediaStreamPath = requireString(record["mediaStreamPath"], `${field}.mediaStreamPath`).trim();
  return {
    id: requireNumber(record["id"], `${field}.id`),
    eventName: requireString(record["eventName"], `${field}.eventName`),
    startDateTime: requireString(record["startDateTime"], `${field}.startDateTime`),
    location: decodeEventLocation(record["eventLocation"], `${field}.eventLocation`),
    agendaId: requireNumber(record["agendaId"], `${field}.agendaId`),
    externalMediaUrl: servedLink(requireNullableString(record["externalMediaUrl"], `${field}.externalMediaUrl`)),
    hostedMediaUrl: directHttpUrl(mediaStreamPath),
    hostsRecording: mediaSourcePath !== "" || mediaStreamPath !== "",
    publishedFiles: requireArrayOf(record["publishedFiles"], `${field}.publishedFiles`, decodePublishedFile),
  };
}

export function decodeCivicClerkEventsPage(raw: unknown): CivicClerkEventsPage {
  const record = requireRecord(raw, "Events");
  const next = record["@odata.nextLink"];
  return {
    events: requireArrayOf(record["value"], "Events.value", decodeEvent),
    nextLink: next === undefined ? null : requireString(next, "Events.@odata.nextLink"),
  };
}

export function decodeCivicClerkEventMedia(raw: unknown): string | null {
  return servedLink(requireNullableString(requireRecord(raw, "EventsMedia")["videoUrl"], "EventsMedia.videoUrl"));
}

function decodeAttachment(raw: unknown, field: string): CivicClerkAttachment {
  const record = requireRecord(raw, field);
  return {
    id: requireNumber(record["id"], `${field}.id`),
    fileName: requireString(record["fileName"], `${field}.fileName`),
    mediaFileName: requireString(record["mediaFileName"], `${field}.mediaFileName`),
  };
}

function decodeReport(raw: unknown, field: string): CivicClerkItemReport {
  const record = requireRecord(raw, field);
  const inPacket = requireNumber(record["includeInPacket"], `${field}.includeInPacket`);
  if (inPacket !== 0 && inPacket !== 1) {
    throw new Error(`${field}.includeInPacket must be 0 or 1, got ${String(inPacket)}`);
  }
  const written = requireString(record["pdfMediaFileName"], `${field}.pdfMediaFileName`).length > 0;
  return {
    id: requireNumber(record["id"], `${field}.id`),
    name: requireString(record["agendaObjItemReportName"], `${field}.agendaObjItemReportName`),
    written,
    inPacket: inPacket === 1 && written,
  };
}

function decodeItemNode(raw: unknown, field: string): CivicClerkItemNode {
  const record = requireRecord(raw, field);
  const isSection = requireNumber(record["isSection"], `${field}.isSection`);
  if (isSection !== 0 && isSection !== 1) {
    throw new Error(`${field}.isSection must be 0 or 1, got ${String(isSection)}`);
  }
  return {
    id: requireNumber(record["id"], `${field}.id`),
    name: requireString(record["agendaObjectItemName"], `${field}.agendaObjectItemName`),
    outlineNumber: requireString(
      record["agendaObjectItemOutlineNumber"],
      `${field}.agendaObjectItemOutlineNumber`,
    ),
    isSection: isSection === 1,
    attachments: requireArrayOf(record["attachmentsList"], `${field}.attachmentsList`, decodeAttachment),
    reports: requireArrayOf(record["reportsList"], `${field}.reportsList`, decodeReport),
    children: requireArrayOf(record["childItems"], `${field}.childItems`, decodeItemNode),
  };
}

export function decodeCivicClerkMeetingItems(raw: unknown): readonly CivicClerkItemNode[] {
  const record = requireRecord(raw, "Meeting");
  return requireArrayOf(record["items"], "Meeting.items", decodeItemNode);
}
