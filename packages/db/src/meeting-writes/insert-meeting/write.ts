import {
  encodePlatformKey,
  requireBoolean,
  requireString,
} from "@councilalerts/shared";
import type {
  ScheduledMeetingLinks,
} from "@councilalerts/civic-sources";
import type {
  PlatformKey,
} from "@councilalerts/shared";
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
import {
  _readMtgMeetingById,
} from "./read-and-primary.js";
import type {
  InsertMtgMeetingParams,
} from "./types.js";

export interface MeetingDisplayUpdate {
  readonly meeting: MtgMeeting;
  readonly previousDate: string;
}

const DEFERRED = "deferred";

async function _lockMeetingForUpdate(
  client: DbClient,
  meetingId: number,
  itemsDeferTo: string | null,
): Promise<{
  readonly date: string;
  readonly deferred: boolean;
  readonly agendaStatus: string;
}> {
  const result = await client.query(
    `SELECT to_char(m.date, 'YYYY-MM-DD') AS date,
            m.agenda_status AS agenda_status,
            EXISTS (
              SELECT 1 FROM mtg_platform_keys k
               WHERE k.meeting_id = m.id AND k.key_type = $2::text
            ) AS ${DEFERRED}
       FROM mtg_meetings m
      WHERE m.id = $1::int
        FOR UPDATE OF m`,
    [meetingId, itemsDeferTo],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `_lockMeetingForUpdate (meeting_id=${String(meetingId)}) — ` +
      `the row disappeared inside this transaction`,
  );
  return {
    date: requireString(row["date"], "mtg_meetings.date"),
    deferred: requireBoolean(row[DEFERRED], DEFERRED),
    agendaStatus: requireString(row["agenda_status"], "mtg_meetings.agenda_status"),
  };
}

export async function _syncScheduledLinks(
  client: DbClient,
  meetingId: number,
  tenantId: string,
  scheduledLinks: ScheduledMeetingLinks | null,
): Promise<void> {
  if (scheduledLinks === null) {
    await client.query(
      `DELETE FROM mtg_scheduled_links sl
        USING mtg_meetings m
        JOIN mtg_bodies b ON b.id = m.body_id
       WHERE sl.meeting_id = $1::int
         AND m.id = sl.meeting_id
         AND b.tenant_id = $2::uuid`,
      [meetingId, tenantId],
    );
    return;
  }
  const result = await client.query(
    `INSERT INTO mtg_scheduled_links (meeting_id, agenda_url, video_url, updated_at)
     SELECT $1::int, $2::text, $3::text, now()
      WHERE EXISTS (
        SELECT 1
          FROM mtg_meetings m
          JOIN mtg_bodies b ON b.id = m.body_id
         WHERE m.id = $1::int
           AND b.tenant_id = $4::uuid
      )
     ON CONFLICT (meeting_id) DO UPDATE
       SET agenda_url = EXCLUDED.agenda_url,
           video_url  = EXCLUDED.video_url,
           updated_at = now()
     RETURNING meeting_id`,
    [meetingId, scheduledLinks.agendaUrl, scheduledLinks.videoUrl, tenantId],
  );
  if (result.rowCount !== 1) {
    throw new Error(
      `_syncScheduledLinks (meeting_id=${String(meetingId)}) — ` +
        `body EXISTS guard rejected the write (meeting not owned by tenant ` +
        `${tenantId.slice(0, 8)}…)`,
    );
  }
}

export async function _updateMeetingDisplay(
  client: DbClient,
  meetingId: number,
  params: InsertMtgMeetingParams,
): Promise<MeetingDisplayUpdate> {
  const before = await _lockMeetingForUpdate(client, meetingId, params.itemsDeferTo ?? null);

  if (params.scheduled && before.agendaStatus !== "scheduled") {
    return {
      meeting: await _readMtgMeetingById(client, meetingId),
      previousDate: before.date,
    };
  }

  const result = await client.query(
    `UPDATE mtg_meetings AS m
        SET agenda_status = CASE
                              WHEN m.agenda_status = 'scheduled' AND NOT $14::boolean THEN 'pending'
                              ELSE m.agenda_status
                            END,
            meeting_type = CASE WHEN $10::boolean THEN m.meeting_type ELSE $2::text END,
            name         = CASE WHEN $10::boolean THEN m.name ELSE $3::text END,
            date         = CASE WHEN $10::boolean THEN m.date ELSE $4::date END,
            is_primary   = CASE WHEN $10::boolean OR m.date = $4::date THEN m.is_primary ELSE false END,
            agenda_url         = CASE WHEN $10::boolean THEN COALESCE(m.agenda_url, $5::text)
                                      ELSE COALESCE($5::text, m.agenda_url) END,
            agenda_extract_url = CASE WHEN $10::boolean THEN COALESCE(m.agenda_extract_url, $11::text)
                                      ELSE COALESCE($11::text, m.agenda_extract_url) END,
            minutes_url  = CASE
                             WHEN m.minutes_url IS NOT NULL AND EXISTS (
                               SELECT 1 FROM mtg_platform_keys k
                                WHERE k.meeting_id = m.id
                                  AND k.key_type = $9::text
                             ) THEN m.minutes_url
                             ELSE COALESCE($6::text, m.minutes_url)
                           END,
            video_url    = CASE WHEN $10::boolean THEN COALESCE(m.video_url, $7::text)
                                ELSE COALESCE($7::text, m.video_url) END,
            start_time   = CASE WHEN $10::boolean THEN COALESCE(m.start_time, $12::time)
                                ELSE COALESCE($12::time, m.start_time) END,
            location     = CASE WHEN $10::boolean THEN COALESCE(m.location, $13::text)
                                ELSE COALESCE($13::text, m.location) END
      WHERE m.id = $1::int
        AND EXISTS (
          SELECT 1 FROM mtg_bodies b
           WHERE b.id = m.body_id
             AND b.tenant_id = $8::uuid
        )
     RETURNING m.*`,
    [
      meetingId,
      params.meetingType,
      params.name,
      params.date,
      params.agendaUrl,
      params.minutesUrl,
      params.videoUrl,
      params.tenantId,
      params.minutesDeferTo ?? null,
      before.deferred,
      params.agendaExtractUrl ?? null,
      params.startTime,
      params.location,
      params.scheduled,
    ],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `_updateMeetingDisplay (meeting_id=${String(meetingId)}) — ` +
      `body EXISTS guard rejected the write (meeting not owned by tenant ` +
      `${params.tenantId.slice(0, 8)}…)`,
  );

  if (before.agendaStatus === "scheduled") {
    await _syncScheduledLinks(
      client,
      meetingId,
      params.tenantId,
      params.scheduled ? params.scheduledLinks : null,
    );
  }
  return {
    meeting: decodeMtgMeeting(toMtgMeetingRow(row)),
    previousDate: before.date,
  };
}

export async function _insertNewMeeting(
  client: DbClient,
  params: InsertMtgMeetingParams,
): Promise<MtgMeeting> {
  const agendaStatus = params.scheduled ? "scheduled" : "pending";
  const result = await client.query(
    `INSERT INTO mtg_meetings
       (body_id, date, start_time, location, meeting_type, name,
        agenda_url, agenda_extract_url, minutes_url, video_url, agenda_status)
     SELECT $1::int, $2::date, $10::time, $11::text, $3::text, $4::text,
            $5::text, $9::text, $6::text, $7::text, $12::text
      WHERE EXISTS (
        SELECT 1 FROM mtg_bodies
         WHERE id = $1::int AND tenant_id = $8::uuid
      )
     RETURNING *`,
    [
      params.bodyId,
      params.date,
      params.meetingType,
      params.name,
      params.agendaUrl,
      params.minutesUrl,
      params.videoUrl,
      params.tenantId,
      params.agendaExtractUrl ?? null,
      params.startTime,
      params.location,
      agendaStatus,
    ],
  );
  const row = _requireFirstRow(
    result.rows[0],
    `_insertNewMeeting (body_id=${String(params.bodyId)}, ` +
      `date=${params.date}, name=${params.name}) — ` +
      `body EXISTS guard rejected the write (body not owned by tenant ` +
      `${params.tenantId.slice(0, 8)}…)`,
  );
  const meeting = decodeMtgMeeting(toMtgMeetingRow(row));
  if (params.scheduledLinks !== null) {
    await _syncScheduledLinks(client, meeting.id, params.tenantId, params.scheduledLinks);
  }
  return meeting;
}

export async function _writePlatformKeys(
  client: DbClient,
  meetingId: number,
  bodyId: number,
  platformKeys: readonly PlatformKey[],
): Promise<void> {
  for (const key of platformKeys) {
    const encoded = encodePlatformKey(key);
    await client.query(
      `INSERT INTO mtg_platform_keys (meeting_id, body_id, key_type, key_value)
       VALUES ($1::int, $2::int, $3::text, $4::text)
       ON CONFLICT (meeting_id, key_type) DO NOTHING`,
      [meetingId, bodyId, encoded.key_type, encoded.key_value],
    );
  }
}
