import {
  assessMinutesContentWithSittings,
  corroborateMisheadedMinutes,
  MINUTES_CONTENT_RULE_VERSION,
  MinutesContentReason,
} from "@councilalerts/civic-sources";
import { requireIndex, requireNumber, requireString } from "@councilalerts/shared";
import type {
  ApprovedMinutesCorroboration,
  CorroboratedMinutesAssessment,
  MinutesCorroborationProof,
  RecordedMinutesSitting,
} from "@councilalerts/civic-sources";
import type { DbClient } from "../_test_hooks.js";

const EMPTY_PROOFS: readonly MinutesCorroborationProof[] = Object.freeze([]);

export interface LoadedMinutesCorroboration {
  readonly corroboration: ApprovedMinutesCorroboration;

  readonly inputHash: string;
}

interface ValidateDocumentMinutesParams {
  readonly tenantId: string;
  readonly documentId: string;
  readonly meetingDate: string;

  readonly loadCorroboration?: (printedDate: string) => Promise<LoadedMinutesCorroboration>;
}

export async function validateDocumentMinutes(
  client: DbClient,
  params: ValidateDocumentMinutesParams,
): Promise<CorroboratedMinutesAssessment> {
  const document = await client.query(
    `SELECT page_count, content_hash, content_revision::text AS revision, minutes_rule_version
       FROM documents WHERE id = $1::uuid AND tenant_id = $2::uuid FOR NO KEY UPDATE`,
    [params.documentId, params.tenantId],
  );
  const row = document.rows[0];
  if (row === undefined) {
    throw new Error(`MINUTES_DOCUMENT_NOT_FOUND: ${params.documentId} is not in the requested tenant`);
  }
  const activeRule = requireNumber(row["minutes_rule_version"], "documents.minutes_rule_version");
  if (activeRule > MINUTES_CONTENT_RULE_VERSION) {
    throw new Error(`MINUTES_RULE_OUTDATED: document ${params.documentId} uses rule ${activeRule}, worker uses ${MINUTES_CONTENT_RULE_VERSION}`);
  }
  const count = requireNumber(row["page_count"], "documents.page_count");
  const hash = requireString(row["content_hash"], "documents.content_hash");
  const revision = requireString(row["revision"], "documents.content_revision");
  const stored = await client.query(
    `SELECT page_number, content FROM document_pages
      WHERE document_id = $1::uuid AND tenant_id = $2::uuid ORDER BY page_number`,
    [params.documentId, params.tenantId],
  );
  const pages = stored.rows.map((page) => ({
    pageNumber: requireNumber(page["page_number"], "document_pages.page_number"),
    content: requireString(page["content"], "document_pages.content"),
  }));
  const initial = assessMinutesContentWithSittings(pages, count, params.meetingDate);
  let assessment: CorroboratedMinutesAssessment = Object.freeze({
    reason: initial.reason,
    dates: initial.dates,
    firstPage: initial.firstPage,
    corroborationProofs: EMPTY_PROOFS,
  });
  let targetRecordedSittings: readonly RecordedMinutesSitting[] | null = initial.recordedSittings;
  let targetRecordedCallTime: string | null = initial.recordedCallTime;
  let corroborationInputHash: string | null = null;
  if (
    params.loadCorroboration !== undefined &&
    initial.reason === MinutesContentReason.WrongDate &&
    initial.dates.length === 1
  ) {
    const printedDate = requireIndex(initial.dates, 0, "printed heading date");
    const loaded = await params.loadCorroboration(printedDate);
    corroborationInputHash = loaded.inputHash;
    assessment = corroborateMisheadedMinutes(pages, count, params.meetingDate, initial, loaded.corroboration);
    if (assessment.reason === MinutesContentReason.Verified) {
      const printedSlice = assessMinutesContentWithSittings(pages, count, printedDate);
      targetRecordedSittings = printedSlice.recordedSittings;
      targetRecordedCallTime = printedSlice.recordedCallTime;
    }
  }
  const dates = await client.query(
    `SELECT claim.date::text AS date,
            EXISTS (
              SELECT 1 FROM document_minutes_checks c
               WHERE c.document_id = $1::uuid
                 AND c.tenant_id = $2::uuid
                 AND c.meeting_date = claim.date
                 AND c.content_revision = $4::bigint
                 AND c.content_hash = $5::text
                 AND c.page_count = $6::int
                 AND c.rule_version = $7::int
            ) AS keep_current
       FROM (
         SELECT $3::date AS date
         UNION SELECT meeting_date FROM documents
          WHERE id=$1::uuid AND tenant_id=$2::uuid AND meeting_date IS NOT NULL
         UNION SELECT meeting_date FROM document_minutes_checks
          WHERE document_id=$1::uuid AND tenant_id=$2::uuid
         UNION SELECT m.date FROM mtg_meetings m JOIN mtg_bodies b ON b.id=m.body_id
          WHERE m.minutes_vault_id=$1::uuid AND b.tenant_id=$2::uuid
       ) claim ORDER BY claim.date`,
    [params.documentId, params.tenantId, params.meetingDate, revision, hash, count, MINUTES_CONTENT_RULE_VERSION],
  );
  for (const claim of dates.rows) {
    const date = requireString(claim["date"], "minutes claim date");
    if (date !== params.meetingDate && claim["keep_current"] === true) continue;
    const isTarget = date === params.meetingDate;
    let evidence: CorroboratedMinutesAssessment;
    let recordedSittings: readonly RecordedMinutesSitting[] | null;
    let recordedCallTime: string | null;
    if (isTarget) {
      evidence = assessment;
      recordedSittings = targetRecordedSittings;
      recordedCallTime = targetRecordedCallTime;
    } else {
      const sibling = assessMinutesContentWithSittings(pages, count, date);
      evidence = Object.freeze({
        reason: sibling.reason,
        dates: sibling.dates,
        firstPage: sibling.firstPage,
        corroborationProofs: EMPTY_PROOFS,
      });
      recordedSittings = sibling.recordedSittings;
      recordedCallTime = sibling.recordedCallTime;
    }
    await client.query(
      `INSERT INTO document_minutes_checks
       (document_id, tenant_id, meeting_date, content_revision, content_hash,
        rule_version, reason, found_dates, first_page, page_count,
        corroboration_proofs, corroboration_input_hash, recorded_sittings, recorded_call_time)
     VALUES ($1::uuid, $2::uuid, $3::date, $4::bigint, $5, $10::int, $6, $7::date[], $8::int, $9::int, $11::text[], $12::text, $13::text[], $14::text)
     ON CONFLICT (document_id, meeting_date) DO UPDATE
       SET tenant_id = EXCLUDED.tenant_id,
           content_revision = EXCLUDED.content_revision,
           content_hash = EXCLUDED.content_hash,
           page_count = EXCLUDED.page_count,
           rule_version = EXCLUDED.rule_version,
           reason = EXCLUDED.reason,
           found_dates = EXCLUDED.found_dates,
           first_page = EXCLUDED.first_page,
           corroboration_proofs = EXCLUDED.corroboration_proofs,
           corroboration_input_hash = EXCLUDED.corroboration_input_hash,
           recorded_sittings = EXCLUDED.recorded_sittings,
           recorded_call_time = EXCLUDED.recorded_call_time,
           checked_at = now()`,
      [
        params.documentId,
        params.tenantId,
        date,
        revision,
        hash,
        evidence.reason,
        [...evidence.dates],
        evidence.firstPage,
        count,
        MINUTES_CONTENT_RULE_VERSION,
        [...evidence.corroborationProofs],
        isTarget ? corroborationInputHash : null,
        recordedSittings === null ? null : [...recordedSittings],
        recordedCallTime,
      ],
    );
  }
  await client.query(
    "UPDATE documents SET minutes_rule_version=$3::int WHERE id=$1::uuid AND tenant_id=$2::uuid",
    [params.documentId, params.tenantId, MINUTES_CONTENT_RULE_VERSION],
  );
  return assessment;
}
