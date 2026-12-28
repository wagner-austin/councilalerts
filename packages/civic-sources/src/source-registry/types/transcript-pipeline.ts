import { transcriptionKeyType } from "../../transcription-key-type.js";
import type { RegisteredBody } from "./body.js";

export const TRANSCRIPT_DOC_TYPE = "transcript";

const _TRANSCRIPT_ACTION_TYPES = ["transcribe_meeting", "redrive_failed_transcriptions"] as const;

export function listTranscriptPipelineViolations(body: RegisteredBody): readonly string[] {

  if (body.ingestionTier === "schedule") {
    return Object.freeze([]);
  }
  const key = `${body.jurisdiction}.${body.body}`;
  const violations: string[] = [];
  const ingesting = (body.meetingSources ?? []).filter((source) =>
    source.actions.some((action) => action.type === "ingest_meeting"),
  );
  const transcribing = [...(body.meetingSources ?? []), ...(body.documentSources ?? [])].filter((source) =>
    source.actions.some((action) => action.type === "transcribe_meeting"),
  );
  for (const source of ingesting) {
    for (const actionType of _TRANSCRIPT_ACTION_TYPES) {
      if (!source.actions.some((action) => action.type === actionType)) {
        violations.push(
          `TRANSCRIPT_ACTION_MISSING: ${key}: watcher "${source.watcherName}" ingests meetings but declares no ` +
            `${actionType}, so the recordings its meetings hold are never transcribed. Fix: take the ` +
            `body's actions from reconciliationActions("${body.jurisdiction}", "${body.body}").`,
        );
      }
    }
  }

  const ingestingNames = new Set(ingesting.map((source) => source.watcherName));
  for (const source of transcribing) {
    if (ingestingNames.has(source.watcherName)) continue;
    if (!source.actions.some((action) => action.type === "redrive_failed_transcriptions")) {
      violations.push(
        `TRANSCRIPT_REDRIVE_MISSING: ${key}: watcher "${source.watcherName}" transcribes but declares no ` +
          `redrive_failed_transcriptions, so a recording whose transcription failed is never submitted again. ` +
          `Fix: declare {type: "redrive_failed_transcriptions", config: {bodySlug: "${body.body}", ` +
          `jurisdiction: "${body.jurisdiction}"}} beside its transcribe_meeting.`,
      );
    }
  }

  for (const source of new Set([...ingesting, ...transcribing])) {
    for (const action of source.actions) {
      if (action.type !== "transcribe_meeting" && action.type !== "redrive_failed_transcriptions") continue;
      const slug = action.config["bodySlug"];
      const jurisdiction = action.config["jurisdiction"];
      if (slug !== body.body || jurisdiction !== body.jurisdiction) {
        violations.push(
          `TRANSCRIPT_ACTION_MISBOUND: ${key}: watcher "${source.watcherName}" declares ${action.type} with ` +
            `{bodySlug: ${JSON.stringify(slug)}, jurisdiction: ${JSON.stringify(jurisdiction)}}, which files ` +
            `its transcripts under another body; expected {bodySlug: "${body.body}", jurisdiction: "${body.jurisdiction}"}.`,
        );
      }
    }
  }
  for (const source of transcribing) {
    if (transcriptionKeyType(source) === null) {
      violations.push(
        `TRANSCRIPT_SOURCE_UNKEYED: ${key}: watcher "${source.watcherName}" transcribes, but its source type ` +
          `"${source.sourceType}" lists neither meetings nor recordings, so no transcript it sent could be ` +
          `filed on a meeting. Fix: declare its key types in LISTING_KEY_TYPES or move its transcription ` +
          `actions to the source that lists the meetings.`,
      );
    }
  }
  const needsCategory = ingesting.length > 0 || transcribing.length > 0;
  if (needsCategory && !body.categories.some((category) => category.docType === TRANSCRIPT_DOC_TYPE)) {
    violations.push(
      `TRANSCRIPT_CATEGORY_MISSING: ${key} transcribes meeting recordings but declares no ` +
        `"${TRANSCRIPT_DOC_TYPE}" category, so the transcriber refuses every transcript as an unregistered ` +
        `category slug. Fix: add {docType: "${TRANSCRIPT_DOC_TYPE}", description: ...} to its categories.`,
    );
  }
  return Object.freeze(violations);
}

export function assertTranscriptPipeline(body: RegisteredBody): void {
  const violations = listTranscriptPipelineViolations(body);
  if (violations.length > 0) {
    throw new Error(`assertTranscriptPipeline: ${violations.join("\n")}`);
  }
}
