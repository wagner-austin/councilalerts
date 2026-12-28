import { createHash } from "node:crypto";
import {
  LITIGATION_AGENDA_PAGE_CAPTION_SQL,
  LITIGATION_AGENDA_PAGE_HEADING_SQL,
  MAX_AGENDA_OUTLINE_PAGES,
  MAX_LITIGATION_AGENDA_PAGE,
  type MeetingAgendaEvidence,
} from "@councilalerts/civic-sources";
import { requireNullableString, requireNumber, requireString } from "@councilalerts/shared";
import type { DbClient } from "../_test_hooks.js";
import type { LoadedMinutesCorroboration } from "../document-writes/minutes-validation.js";

export interface BodyCorroborationScope {
  readonly tenantId: string;
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly heldDates: readonly string[];
  readonly excludeNameTokens: readonly string[];
}

export interface CorroborationContextCache {
  readonly getInputHash: (meetingDate: string, printedDate: string) => Promise<string>;
  readonly loadFor: (meetingDate: string, printedDate: string) => Promise<LoadedMinutesCorroboration>;
}

const EMPTY_AGENDA_EVIDENCE: MeetingAgendaEvidence = Object.freeze({
  itemTitles: Object.freeze([]),
  agendaPages: Object.freeze([]),
  startTime: null,
  startTimes: Object.freeze([]),
});

async function readAgendaEvidenceForDate(
  client: DbClient,
  scope: BodyCorroborationScope,
  date: string,
): Promise<MeetingAgendaEvidence> {
  const meetings = await client.query(
    `SELECT m.id, m.start_time, m.agenda_doc_id::text AS agenda_doc_id
       FROM mtg_meetings m
       JOIN mtg_bodies b ON b.id = m.body_id
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.date         = $4::date
        AND m.agenda_status <> 'scheduled'
      ORDER BY m.id`,
    [scope.tenantId, scope.jurisdiction, scope.bodySlug, date],
  );
  if (meetings.rows.length === 0) return EMPTY_AGENDA_EVIDENCE;
  const meetingIds: number[] = [];
  const agendaDocIds = new Set<string>();
  const startTimes: string[] = [];
  for (const row of meetings.rows) {
    meetingIds.push(requireNumber(row["id"], "mtg_meetings.id"));
    const recordedStart = requireNullableString(row["start_time"], "mtg_meetings.start_time");
    if (recordedStart !== null && !startTimes.includes(recordedStart)) startTimes.push(recordedStart);
    const agendaDocId = requireNullableString(row["agenda_doc_id"], "mtg_meetings.agenda_doc_id");
    if (agendaDocId !== null) agendaDocIds.add(agendaDocId);
  }
  const items = await client.query(
    `SELECT title FROM mtg_agenda_items
      WHERE meeting_id = ANY($1::int[])
      ORDER BY meeting_id, position, id`,
    [meetingIds],
  );
  const itemTitles = items.rows.map((row) => requireString(row["title"], "mtg_agenda_items.title"));
  let agendaPages: readonly string[] = [];
  if (agendaDocIds.size > 0) {
    const pages = await client.query(
      `SELECT content FROM document_pages
        WHERE tenant_id = $1::uuid
          AND document_id = ANY($2::uuid[])
          AND (
            page_number <= $3::int
            OR (
              page_number <= $4::int
              AND content ~* $5::text
              AND content ~* $6::text
            )
          )
        ORDER BY document_id, page_number`,
      [
        scope.tenantId,
        [...agendaDocIds],
        MAX_AGENDA_OUTLINE_PAGES,
        MAX_LITIGATION_AGENDA_PAGE,
        LITIGATION_AGENDA_PAGE_HEADING_SQL,
        LITIGATION_AGENDA_PAGE_CAPTION_SQL,
      ],
    );
    agendaPages = pages.rows.map((row) => requireString(row["content"], "document_pages.content"));
  }
  return { itemTitles, agendaPages, startTime: startTimes[0] ?? null, startTimes };
}

async function readAgendaFingerprintForDate(
  client: DbClient,
  scope: BodyCorroborationScope,
  date: string,
): Promise<string> {
  const result = await client.query(
    `SELECT m.id,
            m.start_time::text AS start_time,
            m.agenda_doc_id::text AS agenda_doc_id,
            ad.content_revision::text AS agenda_revision,
            ad.page_count::text AS agenda_page_count,
            coalesce(
              (SELECT json_agg(i.title ORDER BY i.position, i.id)
                 FROM mtg_agenda_items i
                WHERE i.meeting_id = m.id),
              '[]'::json
            )::text AS item_titles_json
       FROM mtg_meetings m
       JOIN mtg_bodies b ON b.id = m.body_id
       LEFT JOIN documents ad ON ad.id = m.agenda_doc_id AND ad.tenant_id = $1::uuid
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.date         = $4::date
        AND m.agenda_status <> 'scheduled'
      ORDER BY m.id`,
    [scope.tenantId, scope.jurisdiction, scope.bodySlug, date],
  );
  return JSON.stringify(result.rows.map((row) => [
    requireNumber(row["id"], "mtg_meetings.id"),
    requireNullableString(row["start_time"], "mtg_meetings.start_time"),
    requireNullableString(row["agenda_doc_id"], "mtg_meetings.agenda_doc_id"),
    requireNullableString(row["agenda_revision"], "documents.content_revision"),
    requireNullableString(row["agenda_page_count"], "documents.page_count"),
    requireString(row["item_titles_json"], "mtg_agenda_items.titles"),
  ]));
}

export function createCorroborationContextCache(
  client: DbClient,
  scope: BodyCorroborationScope,
): CorroborationContextCache {
  const agendaCache = new Map<string, MeetingAgendaEvidence>();
  const fingerprintCache = new Map<string, string>();

  const getAgendaEvidence = async (date: string): Promise<MeetingAgendaEvidence> => {
    const cached = agendaCache.get(date);
    if (cached !== undefined) return cached;
    const loaded = await readAgendaEvidenceForDate(client, scope, date);
    agendaCache.set(date, loaded);
    return loaded;
  };

  const getAgendaFingerprint = async (date: string): Promise<string> => {
    const cached = fingerprintCache.get(date);
    if (cached !== undefined) return cached;
    const loaded = await readAgendaFingerprintForDate(client, scope, date);
    fingerprintCache.set(date, loaded);
    return loaded;
  };

  const getInputHash = async (meetingDate: string, printedDate: string): Promise<string> => {
    const [mFp, dFp] = await Promise.all([
      getAgendaFingerprint(meetingDate),
      getAgendaFingerprint(printedDate),
    ]);
    let lastBeforeM: string | null = null;
    const intervening: string[] = [];
    for (const d of scope.heldDates) {
      if (d < meetingDate) lastBeforeM = d;
      if (d > printedDate && d < meetingDate) intervening.push(d);
    }
    return createHash("sha256")
      .update(JSON.stringify({
        meetingDate,
        printedDate,
        mFp,
        dFp,
        lastBeforeM,
        intervening,
        excludeNameTokens: scope.excludeNameTokens,
      }))
      .digest("hex");
  };

  const loadFor = async (
    meetingDate: string,
    printedDate: string,
  ): Promise<LoadedMinutesCorroboration> => {
    const [meetingAgenda, printedDateAgenda, inputHash] = await Promise.all([
      getAgendaEvidence(meetingDate),
      getAgendaEvidence(printedDate),
      getInputHash(meetingDate, printedDate),
    ]);
    return {
      corroboration: {
        approvalNamedMeeting: true,
        meetingAgenda,
        printedDateAgenda,
        bodyHeldDates: scope.heldDates,
        excludeNameTokens: scope.excludeNameTokens,
      },
      inputHash,
    };
  };

  return { getInputHash, loadFor };
}
