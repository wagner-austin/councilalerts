import type {
  DbClient,
} from "../../_test_hooks.js";
import {
  decodeMtgMeeting,
} from "../../types/mtg-meeting.js";
import type {
  MtgMeeting,
} from "../../types/mtg-meeting.js";
import {
  _requireFirstRow,
  toMtgMeetingRow,
} from "../_row-mapping.js";
import { resolveBodyId } from "../resolve-body.js";

export async function _readMtgMeetingById(
  client: DbClient,
  meetingId: number,
): Promise<MtgMeeting> {
  const result = await client.query(
    `SELECT * FROM mtg_meetings WHERE id = $1::int`,
    [meetingId],
  );
  return decodeMtgMeeting(
    toMtgMeetingRow(
      _requireFirstRow(
        result.rows[0],
        `_readMtgMeetingById(id=${String(meetingId)}) — concurrent delete race`,
      ),
    ),
  );
}

export async function _lockPrimaryElectionForBody(
  client: DbClient,
  bodyId: number,
): Promise<void> {
  await client.query(
    `SELECT mtg_lock_primary_election($1::int)`,
    [bodyId],
  );
}

export async function lockPrimaryElectionForBodyBySlug(
  client: DbClient,
  tenantId: string,
  jurisdiction: string,
  bodySlug: string,
): Promise<number> {
  const bodyId = await resolveBodyId(client, tenantId, jurisdiction, bodySlug);
  await _lockPrimaryElectionForBody(client, bodyId);
  return bodyId;
}

export async function _redesignatePrimaryForBodyDate(
  client: DbClient,
  bodyId: number,
  date: string,
): Promise<void> {
  await client.query(
    `SELECT mtg_redesignate_primary_for_body_date($1::int, $2::date)`,
    [bodyId, date],
  );
}

export const _CANCEL_CLOSED_PATTERN: RegExp = /CANCEL|CLOSED/i;
