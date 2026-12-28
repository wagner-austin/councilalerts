import { requireIsoDate, requireString, requireUuid } from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import { insertDocumentWithDedup } from "../document-writes/dedup.js";
import { storeDocumentPages } from "../document-writes/pages.js";

import { _requireFirstRow } from "./_row-mapping.js";
import { validateDocumentMinutes } from "../document-writes/minutes-validation.js";

interface InsertSyntheticMinutesDocumentParams {

  readonly tenantId: string;

  readonly meetingId: number;

  readonly category: string;

  readonly title: string;

  readonly source: string;

  readonly minutesText: string;

  readonly meetingDate: string;
}

interface SyntheticMinutesResult {

  readonly documentId: string;

  readonly isNew: boolean;
}

export async function insertSyntheticMinutesDocument(
  client: DbClient,
  params: InsertSyntheticMinutesDocumentParams,
): Promise<SyntheticMinutesResult> {
  if (params.minutesText.length === 0) {
    throw new Error(
      "insertSyntheticMinutesDocument: minutesText must be non-empty " +
        "(producers pass null when no embedded minutes are present)",
    );
  }
  const validatedMeetingDate = requireIsoDate(
    params.meetingDate,
    `${params.category} metadata.meetingDate`,
  );
  const meeting = await client.query(
    `SELECT m.date::text AS date FROM mtg_meetings m JOIN mtg_bodies b ON b.id=m.body_id
      WHERE m.id=$1::int AND b.tenant_id=$2::uuid`,
    [params.meetingId, params.tenantId],
  );
  const meetingRow = _requireFirstRow(meeting.rows[0], "insertSyntheticMinutesDocument: target meeting");
  const recordedDate = requireString(meetingRow["date"], "meeting.date");
  const insertResult = await insertDocumentWithDedup(client, {
    tenantId: params.tenantId,
    title: params.title,
    source: params.source,
    format: "txt",
    category: params.category,
    metadata: Object.freeze({ meetingDate: validatedMeetingDate }),
    pages: [params.minutesText],
    meetingDate: validatedMeetingDate,
  });

  await storeDocumentPages(client, {
    tenantId: params.tenantId,
    documentId: insertResult.document.id,
    pages: [Object.freeze({ pageNumber: 1, content: params.minutesText })],
  });
  await validateDocumentMinutes(client, {
    tenantId: params.tenantId, documentId: insertResult.document.id, meetingDate: recordedDate,
  });
  const updateResult = await client.query(
    `UPDATE mtg_meetings
        SET minutes_vault_id = CASE
          WHEN minutes_vault_id IS NOT NULL
           AND (
             document_minutes_sitting_grade($3::uuid, body_id, date, meeting_type) < 2
             OR document_minutes_sitting_grade($3::uuid, body_id, date, meeting_type)
                < document_minutes_sitting_grade(minutes_vault_id, body_id, date, meeting_type)
           )
          THEN minutes_vault_id
          ELSE $3::uuid END
      WHERE id = $1::int
        AND EXISTS (
          SELECT 1 FROM mtg_bodies
           WHERE id = mtg_meetings.body_id
             AND tenant_id = $2::uuid
        )
      RETURNING id`,
    [params.meetingId, params.tenantId, insertResult.document.id],
  );
  _requireFirstRow(
    updateResult.rows[0],
    `insertSyntheticMinutesDocument(tenant=${params.tenantId.slice(0, 8)}…, meetingId=${String(params.meetingId)})`,
  );
  return {
    documentId: requireUuid(insertResult.document.id, "documents.id"),
    isNew: insertResult.isNew,
  };
}
