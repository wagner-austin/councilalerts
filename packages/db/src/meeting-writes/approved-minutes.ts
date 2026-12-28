import {
  approvedMinutesOf,
  AttachmentKind,
  MeetingType,
  MINUTES_CONTENT_RULE_VERSION,
  MinutesContentReason,
  MINUTES_SPELLING_PATTERN,
  type ApprovingMeeting,
  type MeetingAwaitingMinutes,
  type MinutesApprovalAttachment,
  type MinutesApprovalSource,
} from "@councilalerts/civic-sources";
import {
  requireMember,
  requireNullableString,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

import type { DbClient } from "../_test_hooks.js";
import type { LinkMtgResult } from "./link-by-url.js";
import {
  validateDocumentMinutes,
  type LoadedMinutesCorroboration,
} from "../document-writes/minutes-validation.js";
import { createCorroborationContextCache } from "./approved-minutes-corroboration.js";

interface LinkApprovedMinutesForBodyParams {

  readonly tenantId: string;

  readonly jurisdiction: string;

  readonly bodySlug: string;

  readonly approvals: MinutesApprovalSource;
}

interface ItemDraft {
  readonly title: string;
  readonly section: string | null;
  readonly description: string | null;
  readonly attachments: MinutesApprovalAttachment[];
}

interface AwaitingMeeting extends MeetingAwaitingMinutes {
  readonly bodyId: number;
  readonly documentId: string | null;
  readonly corroboratedLink: boolean;
}

interface CachedVerdict {
  readonly reason: string;
  readonly printedDate: string | null;
  readonly foundCount: number;
  readonly corroborationProofCount: number;
  readonly corroborationInputHash: string | null;
}

async function readApprovals(
  client: DbClient,
  params: LinkApprovedMinutesForBodyParams,
): Promise<{ readonly approving: readonly ApprovingMeeting[]; readonly documents: ReadonlyMap<string, string | null> }> {
  const result = await client.query(
    `SELECT m.date::text AS date, i.id AS item_id, i.title AS item_title, i.section, i.description,
            a.id AS attachment_id, a.title AS attachment_title, a.attachment_type, a.vault_doc_id::text AS vault_doc_id
       FROM mtg_meetings m
       JOIN mtg_bodies b        ON b.id = m.body_id
       JOIN mtg_agenda_items i  ON i.meeting_id = m.id
       JOIN mtg_attachments a   ON a.agenda_item_id = i.id
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.agenda_status <> 'scheduled'
        AND (i.title ~* $4::text OR a.title ~* $4::text)
      ORDER BY m.date, i.id, a.id`,
    [params.tenantId, params.jurisdiction, params.bodySlug, MINUTES_SPELLING_PATTERN],
  );
  const meetings = new Map<string, Map<number, ItemDraft>>();
  const documents = new Map<string, string | null>();
  for (const row of result.rows) {
    const date = requireString(row["date"], "mtg_meetings.date");
    const itemId = requireNumber(row["item_id"], "mtg_agenda_items.id");
    const key = String(requireNumber(row["attachment_id"], "mtg_attachments.id"));
    const items = meetings.get(date) ?? new Map<number, ItemDraft>();
    meetings.set(date, items);
    const item = items.get(itemId) ?? {
      title: requireString(row["item_title"], "mtg_agenda_items.title"),
      section: requireNullableString(row["section"], "mtg_agenda_items.section"),
      description: requireNullableString(row["description"], "mtg_agenda_items.description"),
      attachments: [],
    };
    items.set(itemId, item);
    item.attachments.push({
      url: key,
      title: requireString(row["attachment_title"], "mtg_attachments.title"),
      attachmentType: requireMember(row["attachment_type"], "mtg_attachments.attachment_type", AttachmentKind),
    });
    documents.set(key, requireNullableString(row["vault_doc_id"], "mtg_attachments.vault_doc_id"));
  }
  const approving = [...meetings].map(([date, items]) => ({ date, items: [...items.values()] }));
  return { approving, documents };
}

async function readMeetings(
  client: DbClient,
  params: LinkApprovedMinutesForBodyParams,
): Promise<{
  readonly dates: ReadonlySet<string>;
  readonly heldDates: readonly string[];
  readonly bodyName: string;
  readonly awaiting: readonly AwaitingMeeting[];
}> {
  const result = await client.query(
    `SELECT m.id, m.body_id, m.date::text AS date, m.meeting_type, m.minutes_vault_id::text AS document_id,
            b.name AS body_name,
            EXISTS (
              SELECT 1 FROM documents d JOIN document_minutes_checks c ON c.document_id = d.id
               WHERE d.id = m.minutes_vault_id AND c.tenant_id = d.tenant_id
                 AND c.meeting_date = m.date
                 AND cardinality(c.corroboration_proofs) > 0
            ) AS corroborated_link,
            (m.date < CURRENT_DATE
             AND m.meeting_type <> 'cancelled'
             AND (
               document_minutes_sitting_grade(m.minutes_vault_id, m.body_id, m.date, m.meeting_type) < 3
               OR EXISTS (
                 SELECT 1 FROM documents d
                  WHERE d.id = m.minutes_vault_id AND d.tenant_id = b.tenant_id
                    AND d.minutes_rule_version < $4::int
               )
               OR EXISTS (
                 SELECT 1 FROM documents d JOIN document_minutes_checks c ON c.document_id = d.id
                  WHERE d.id = m.minutes_vault_id AND c.tenant_id = d.tenant_id
                    AND c.meeting_date = m.date
                    AND cardinality(c.corroboration_proofs) > 0
               )
             )) AS awaiting
       FROM mtg_meetings m
       JOIN mtg_bodies b ON b.id = m.body_id
      WHERE b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.agenda_status <> 'scheduled'
      ORDER BY m.date, m.id`,
    [params.tenantId, params.jurisdiction, params.bodySlug, MINUTES_CONTENT_RULE_VERSION],
  );
  const dates = new Set<string>();
  const heldDateSet = new Set<string>();
  let bodyName = "";
  const publicSittingsByDate = new Map<string, number>();
  const pending: {
    readonly id: number;
    readonly bodyId: number;
    readonly date: string;
    readonly meetingType: MeetingType;
    readonly documentId: string | null;
    readonly corroboratedLink: boolean;
  }[] = [];
  for (const row of result.rows) {
    const date = requireString(row["date"], "mtg_meetings.date");
    const meetingType = requireMember(row["meeting_type"], "mtg_meetings.meeting_type", MeetingType);
    if (bodyName.length === 0) bodyName = requireString(row["body_name"], "mtg_bodies.name");
    dates.add(date);
    if (meetingType !== MeetingType.Cancelled) {
      heldDateSet.add(date);
      if (meetingType !== MeetingType.ClosedSession) {
        publicSittingsByDate.set(date, (publicSittingsByDate.get(date) ?? 0) + 1);
      }
    }
    if (row["awaiting"] !== true) continue;
    pending.push({
      id: requireNumber(row["id"], "mtg_meetings.id"),
      bodyId: requireNumber(row["body_id"], "mtg_meetings.body_id"),
      date,
      meetingType,
      documentId: requireNullableString(row["document_id"], "mtg_meetings.minutes_vault_id"),
      corroboratedLink: row["corroborated_link"] === true,
    });
  }
  const awaiting: AwaitingMeeting[] = pending.map((meeting) => ({
    ...meeting,
    soleSitting:
      meeting.meetingType !== MeetingType.ClosedSession && publicSittingsByDate.get(meeting.date) === 1,
  }));
  return { dates, heldDates: [...heldDateSet].sort(), bodyName, awaiting };
}

export async function linkApprovedMinutesForBody(
  client: DbClient,
  params: LinkApprovedMinutesForBodyParams,
): Promise<LinkMtgResult> {
  const { approving, documents } = await readApprovals(client, params);
  const { dates, heldDates, bodyName, awaiting } = await readMeetings(client, params);
  const candidates = approvedMinutesOf(approving, awaiting, dates, params.approvals);
  const candidateDocIds = new Set<string>();
  const candidateDates = new Set<string>();
  for (const meeting of awaiting) {
    if (meeting.corroboratedLink) {
      candidateDates.add(meeting.date);
      candidateDocIds.add(requireString(meeting.documentId, `corroborated document of meeting ${meeting.id}`));
    }
    const entries = candidates.get(meeting.id);
    if (entries === undefined) continue;
    candidateDates.add(meeting.date);
    if (meeting.documentId !== null) candidateDocIds.add(meeting.documentId);
    for (const entry of entries) {
      const documentId = requireNullableString(documents.get(entry.key), `the document of attachment ${entry.key}`);
      if (documentId !== null) candidateDocIds.add(documentId);
    }
  }

  for (const meeting of awaiting) {
    if (meeting.documentId !== null && !meeting.corroboratedLink && candidateDates.has(meeting.date)) {
      candidateDocIds.add(meeting.documentId);
    }
  }

  const cachedVerdicts = new Map<string, CachedVerdict>();
  if (candidateDocIds.size > 0) {
    const existing = await client.query(
      `SELECT c.document_id::text AS document_id,
              c.meeting_date::text AS meeting_date,
              c.reason,
              c.found_dates[1]::text AS printed_date,
              cardinality(c.found_dates) AS found_count,
              cardinality(c.corroboration_proofs) AS corroboration_proof_count,
              c.corroboration_input_hash
         FROM document_minutes_checks c
         JOIN documents d ON d.id = c.document_id
        WHERE c.tenant_id = $1::uuid
          AND c.document_id = ANY($2::uuid[])
          AND c.meeting_date = ANY($3::date[])
          AND c.rule_version = $4::int
          AND c.content_revision = d.content_revision
          AND c.page_count = d.page_count`,
      [params.tenantId, [...candidateDocIds], [...candidateDates], MINUTES_CONTENT_RULE_VERSION],
    );
    for (const row of existing.rows) {
      const docId = requireString(row["document_id"], "document_minutes_checks.document_id");
      const mDate = requireString(row["meeting_date"], "document_minutes_checks.meeting_date");
      cachedVerdicts.set(`${docId}:${mDate}`, {
        reason: requireString(row["reason"], "document_minutes_checks.reason"),
        printedDate: requireNullableString(row["printed_date"], "document_minutes_checks.found_dates[1]"),
        foundCount: requireNumber(row["found_count"], "cardinality(document_minutes_checks.found_dates)"),
        corroborationProofCount: requireNumber(
          row["corroboration_proof_count"],
          "cardinality(document_minutes_checks.corroboration_proofs)",
        ),
        corroborationInputHash: requireNullableString(
          row["corroboration_input_hash"],
          "document_minutes_checks.corroboration_input_hash",
        ),
      });
    }
  }
  const corroborationCache = createCorroborationContextCache(client, {
    tenantId: params.tenantId,
    jurisdiction: params.jurisdiction,
    bodySlug: params.bodySlug,
    heldDates,
    excludeNameTokens: [params.jurisdiction, params.bodySlug, bodyName],
  });
  const evaluateDocument = async (
    documentId: string,
    meetingDate: string,
    namedByApproval: boolean,
  ): Promise<string> => {
    const cacheKey = `${documentId}:${meetingDate}`;
    const cached = cachedVerdicts.get(cacheKey);
    let needsEval = cached === undefined;
    if (cached !== undefined) {
      const isCorroboratedRow = cached.corroborationProofCount > 0;
      const isSingleWrongDate =
        cached.reason === MinutesContentReason.WrongDate && cached.foundCount === 1;
      if (isCorroboratedRow && !namedByApproval) {
        needsEval = true;
      } else if (namedByApproval && (isSingleWrongDate || isCorroboratedRow)) {
        const printedDate = requireString(cached.printedDate, "cached printed heading date");
        needsEval =
          cached.corroborationInputHash !== (await corroborationCache.getInputHash(meetingDate, printedDate));
      }
    }
    if (!needsEval && cached !== undefined) return cached.reason;
    let evaluatedHash: string | null = null;
    const loadCorroboration = namedByApproval
      ? async (printedDate: string): Promise<LoadedMinutesCorroboration> => {
        const loaded = await corroborationCache.loadFor(meetingDate, printedDate);
        evaluatedHash = loaded.inputHash;
        return loaded;
      }
      : undefined;
    const assessment = await validateDocumentMinutes(client, {
      tenantId: params.tenantId,
      documentId,
      meetingDate,
      ...(loadCorroboration !== undefined ? { loadCorroboration } : {}),
    });
    cachedVerdicts.set(cacheKey, {
      reason: assessment.reason,
      printedDate: assessment.dates[0] ?? null,
      foundCount: assessment.dates.length,
      corroborationProofCount: assessment.corroborationProofs.length,
      corroborationInputHash: evaluatedHash,
    });
    return assessment.reason;
  };

  const corroboratedMeetingIds = new Set(
    awaiting.filter((meeting) => meeting.corroboratedLink).map((meeting) => meeting.id),
  );
  const clearedMeetingIds: number[] = [];
  for (const meeting of awaiting) {
    if (meeting.corroboratedLink && !candidates.has(meeting.id)) {
      const docId = requireString(meeting.documentId, `corroborated document of meeting ${meeting.id}`);
      await evaluateDocument(docId, meeting.date, false);
      clearedMeetingIds.push(meeting.id);
    } else if (meeting.documentId !== null && !meeting.corroboratedLink && candidateDates.has(meeting.date)) {
      await evaluateDocument(meeting.documentId, meeting.date, false);
    }
  }

  const sittingGrade = async (
    documentId: string,
    meeting: AwaitingMeeting,
  ): Promise<number> => {
    const check = await client.query(
      `SELECT document_minutes_sitting_grade($1::uuid, $2::int, $3::date, $4::text)::int AS grade`,
      [documentId, meeting.bodyId, meeting.date, meeting.meetingType],
    );
    return requireNumber(check.rows[0]?.["grade"], "document_minutes_sitting_grade");
  };

  const meetingIds: number[] = [];
  const documentIds: string[] = [];
  for (const meeting of awaiting) {
    const entries = candidates.get(meeting.id);
    if (entries === undefined) continue;
    const meetingId = meeting.id;
    const meetingDate = meeting.date;
    const current = meeting.documentId;
    const namedDocIds = new Set<string>();
    for (const entry of entries) {
      if (!entry.namedByApproval) continue;
      const docId = requireNullableString(documents.get(entry.key), `the document of attachment ${entry.key}`);
      if (docId !== null) namedDocIds.add(docId);
    }
    let currentGrade = 0;
    if (current !== null) {
      const currentReason = await evaluateDocument(current, meetingDate, namedDocIds.has(current));
      if (currentReason === MinutesContentReason.Verified) {
        currentGrade = await sittingGrade(current, meeting);
        if (currentGrade === 3) continue;
      }
    }
    let bestDocId: string | null = null;
    let bestGrade = currentGrade;
    for (const entry of entries) {
      const documentId = requireNullableString(documents.get(entry.key), `the document of attachment ${entry.key}`);
      if (documentId === null) continue;
      const reason = await evaluateDocument(documentId, meetingDate, entry.namedByApproval);
      if (reason === MinutesContentReason.Verified) {
        const candidateGrade = await sittingGrade(documentId, meeting);
        if (candidateGrade >= 2 && candidateGrade > bestGrade) {
          bestDocId = documentId;
          bestGrade = candidateGrade;
          if (bestGrade === 3) break;
        }
      }
    }
    if (bestDocId !== null) {
      meetingIds.push(meetingId);
      documentIds.push(bestDocId);
    } else if (corroboratedMeetingIds.has(meetingId)) {
      clearedMeetingIds.push(meetingId);
    }
  }
  if (clearedMeetingIds.length > 0) {
    await client.query(
      `UPDATE mtg_meetings m
          SET minutes_vault_id = NULL
         FROM mtg_bodies b
        WHERE m.id = ANY($4::int[])
          AND b.id = m.body_id
          AND b.tenant_id    = $1::uuid
          AND b.jurisdiction = $2::text
          AND b.slug         = $3::text
          AND m.agenda_status <> 'scheduled'
          AND document_minutes_sitting_grade(m.minutes_vault_id, m.body_id, m.date, m.meeting_type) <= 1`,
      [params.tenantId, params.jurisdiction, params.bodySlug, clearedMeetingIds],
    );
  }
  if (meetingIds.length === 0) return { linkedCount: 0, linkedIds: Object.freeze([]) };
  const result = await client.query(
    `UPDATE mtg_meetings m
        SET minutes_vault_id = v.document_id
       FROM unnest($4::int[], $5::uuid[]) AS v(meeting_id, document_id), mtg_bodies b
      WHERE m.id = v.meeting_id
        AND b.id = m.body_id
        AND b.tenant_id    = $1::uuid
        AND b.jurisdiction = $2::text
        AND b.slug         = $3::text
        AND m.agenda_status <> 'scheduled'
        AND document_minutes_sitting_grade(v.document_id, m.body_id, m.date, m.meeting_type) >= 2
        AND document_minutes_sitting_grade(v.document_id, m.body_id, m.date, m.meeting_type)
            > document_minutes_sitting_grade(m.minutes_vault_id, m.body_id, m.date, m.meeting_type)
     RETURNING m.id`,
    [params.tenantId, params.jurisdiction, params.bodySlug, meetingIds, documentIds],
  );
  const linkedIds = result.rows.map((row) => requireNumber(row["id"], "mtg_meetings.id"));
  return { linkedCount: linkedIds.length, linkedIds: Object.freeze(linkedIds) };
}
