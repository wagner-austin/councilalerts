import type { MeetingType } from "@councilalerts/civic-sources";
import {
  requireArrayOf,
  requireMember,
  requireNumber,
  requireString,
} from "@councilalerts/shared";
import type { PlatformKey } from "@councilalerts/shared";
import type { DbClient } from "../../_test_hooks.js";
import { _requireFirstRow } from "../_row-mapping.js";

export enum SittingCandidates {
  OfTheSitting = "of_the_sitting",
  NamingNone = "naming_none",
  OfAnotherSitting = "of_another_sitting",
}

interface RecordingSittingAmbiguousParams {
  readonly bodyId: number;
  readonly date: string;
  readonly meetingType: MeetingType;
  readonly meetingIds: readonly number[];
  readonly candidates: SittingCandidates;
}

interface RecordingSittingUnmatchedParams {
  readonly bodyId: number;
  readonly date: string;
  readonly meetingType: MeetingType;
  readonly meetingIds: readonly number[];
}

export class RecordingSittingAmbiguousError extends Error {
  readonly bodyId: number;
  readonly date: string;
  readonly meetingType: MeetingType;
  readonly meetingIds: readonly number[];
  readonly candidates: SittingCandidates;

  constructor(params: RecordingSittingAmbiguousParams) {
    const listed = params.meetingIds.map(String).join(", ");
    const counted = String(params.meetingIds.length);
    let recording = "a recording of that sitting";
    let held: string;
    if (params.candidates === SittingCandidates.OfTheSitting) {
      held = `${counted} ${params.meetingType} meetings on ${params.date} (${listed})`;
    } else if (params.candidates === SittingCandidates.NamingNone) {
      held = `no meeting naming the ${params.meetingType} sitting on ${params.date} but ${counted} naming none (${listed})`;
    } else {
      held = `no ${params.meetingType} meeting on ${params.date} but ${counted} naming another sitting (${listed})`;
      recording = "a recording whose title names no sitting";
    }
    super(
      `RECORDING_SITTING_AMBIGUOUS: body ${String(params.bodyId)} holds ${held}, so ${recording} ` +
        "cannot name the one it records; nothing was written",
    );
    this.name = "RecordingSittingAmbiguousError";
    this.bodyId = params.bodyId;
    this.date = params.date;
    this.meetingType = params.meetingType;
    this.meetingIds = params.meetingIds;
    this.candidates = params.candidates;
  }
}

export class RecordingSittingUnmatchedError extends Error {
  readonly bodyId: number;
  readonly date: string;
  readonly meetingType: MeetingType;
  readonly meetingIds: readonly number[];

  constructor(params: RecordingSittingUnmatchedParams) {
    const listed = params.meetingIds.map(String).join(", ");
    const counted = params.meetingIds.length === 1 ? "1 meeting" : `${String(params.meetingIds.length)} meetings`;
    const pronoun = params.meetingIds.length === 1 ? "it" : "them";
    super(
      `RECORDING_SITTING_UNMATCHED: body ${String(params.bodyId)} holds no ${params.meetingType} ` +
        `meeting on ${params.date} but ${counted} its source registered naming another ` +
        `sitting (${listed}), so a recording of that sitting is neither filed on ` +
        `${pronoun} nor given a row beside ${pronoun}; nothing was written`,
    );
    this.name = "RecordingSittingUnmatchedError";
    this.bodyId = params.bodyId;
    this.date = params.date;
    this.meetingType = params.meetingType;
    this.meetingIds = params.meetingIds;
  }
}

export interface ResolveRecordingSittingParams {
  readonly tenantId: string;
  readonly bodyId: number;
  readonly date: string;
  readonly meetingType: MeetingType;
  readonly name: string;
  readonly distinctFrom?: readonly PlatformKey[];
}

export async function resolveRecordingSitting(
  client: DbClient,
  params: ResolveRecordingSittingParams,
): Promise<number | null> {
  const distinct = params.distinctFrom ?? [];
  const result = await client.query(
    `SELECT outcome, meeting_id, candidate_tier, candidate_ids
       FROM mtg_resolve_recording_sitting(
         $1::uuid, $2::int, $3::date, $4::text, $5::text, $6::text[], $7::text[]
       )`,
    [
      params.tenantId,
      params.bodyId,
      params.date,
      params.meetingType,
      params.name,
      distinct.map((k) => k.keyType),
      distinct.map((k) => k.keyValue),
    ],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `mtg_resolve_recording_sitting (body_id=${String(params.bodyId)}, date=${params.date})`,
  );
  const outcome = requireString(row["outcome"], "mtg_resolve_recording_sitting.outcome");
  if (outcome === "ambiguous") {
    throw new RecordingSittingAmbiguousError({
      bodyId: params.bodyId,
      date: params.date,
      meetingType: params.meetingType,
      meetingIds: requireArrayOf(
        row["candidate_ids"],
        "mtg_resolve_recording_sitting.candidate_ids",
        requireNumber,
      ),
      candidates: requireMember(
        row["candidate_tier"],
        "mtg_resolve_recording_sitting.candidate_tier",
        SittingCandidates,
      ),
    });
  }
  if (outcome === "unmatched") {
    throw new RecordingSittingUnmatchedError({
      bodyId: params.bodyId,
      date: params.date,
      meetingType: params.meetingType,
      meetingIds: requireArrayOf(
        row["candidate_ids"],
        "mtg_resolve_recording_sitting.candidate_ids",
        requireNumber,
      ),
    });
  }
  if (outcome === "none") {
    return null;
  }
  return requireNumber(row["meeting_id"], "mtg_resolve_recording_sitting.meeting_id");
}

export async function stampRecordingVideoUrl(
  client: DbClient,
  meetingId: number,
  tenantId: string,
  videoUrl: string | null,
): Promise<void> {
  await client.query(
    `UPDATE mtg_meetings AS m
        SET video_url = COALESCE(m.video_url, $2::text)
      WHERE m.id = $1::int
        AND EXISTS (
          SELECT 1 FROM mtg_bodies b
           WHERE b.id = m.body_id
             AND b.tenant_id = $3::uuid
        )`,
    [meetingId, videoUrl, tenantId],
  );
}
