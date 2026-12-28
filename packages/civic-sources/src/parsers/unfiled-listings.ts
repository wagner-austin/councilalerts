import {
  decodePlatformKey,
  encodePlatformKey,
  requireIsoDate,
  requireMember,
  requireOptionalString,
  requireString,
  type PlatformKey,
} from "@councilalerts/shared";

import type { EncodedPlatformKey } from "./meeting-types/meeting.js";
import { decodeRecordArray } from "./meeting-types/decode-helpers.js";

export enum UnfiledReason {

  NoEventRecordsIt = "no_event_records_it",

  SeveralEventsNameIt = "several_events_name_it",

  TestMeeting = "test_meeting",

  PostedBeforeItsDay = "posted_before_its_day",

  EmptyStart = "empty_start",

  LegistarTraining = "legistar_training",
}

export interface UnfiledListing {

  readonly date: string;

  readonly name: string;

  readonly recording: string | null;

  readonly keys: readonly PlatformKey[];

  readonly unrecordedMeetings: readonly PlatformKey[];

  readonly reason: UnfiledReason;
}

interface EncodedUnfiledListing {
  readonly date: string;
  readonly name: string;
  readonly recording: string | null;
  readonly keys: readonly EncodedPlatformKey[];
  readonly unrecorded_meetings: readonly EncodedPlatformKey[];
  readonly reason: UnfiledReason;
}

export function encodeUnfiledListing(listing: UnfiledListing): EncodedUnfiledListing {
  return Object.freeze({
    date: listing.date,
    name: listing.name,
    recording: listing.recording,
    keys: Object.freeze(listing.keys.map(encodePlatformKey)),
    unrecorded_meetings: Object.freeze(listing.unrecordedMeetings.map(encodePlatformKey)),
    reason: listing.reason,
  });
}

export function decodeUnfiledListing(raw: Readonly<Record<string, unknown>>, field: string): UnfiledListing {
  return Object.freeze({
    date: requireIsoDate(raw["date"], `${field}.date`),
    name: requireString(raw["name"], `${field}.name`),
    recording: requireOptionalString(raw["recording"], `${field}.recording`),
    keys: Object.freeze(decodeRecordArray(raw, "keys", `${field}.keys`, decodePlatformKey)),
    unrecordedMeetings: Object.freeze(
      decodeRecordArray(raw, "unrecorded_meetings", `${field}.unrecorded_meetings`, decodePlatformKey),
    ),
    reason: requireMember(raw["reason"], `${field}.reason`, UnfiledReason),
  });
}
