import type {
  RegisteredBody,
} from "./body.js";
import type {
  RegisteredMeetingSource,
} from "./flood-control.js";

function collectRedriveWithoutSubmitCapability(
  body: RegisteredBody,
  sources: readonly RegisteredMeetingSource[],
  violations: string[],
): void {
  const key = `${body.jurisdiction}.${body.body}`;
  for (const source of sources) {
    const declaresRedrive = source.actions.some(
      (a) => a.type === "redrive_stranded_attachments",
    );
    if (!declaresRedrive) continue;
    const canSubmitAttachments = source.actions.some(
      (a) => a.type === "extract_pdf" && a.config["source"] === "attachments",
    );
    if (canSubmitAttachments) continue;
    violations.push(
      `${key}: watcher "${source.watcherName}" declares redrive_stranded_attachments but has no ` +
        `extract_pdf action with source "attachments", so it reopens meetings whose per-item ` +
        `attachments it can never submit — unbounded futile work. Meeting ownership is ` +
        `per-platform, so a sibling watcher's attachments arm does NOT cover this source's ` +
        `meetings. Fix: either add {type: "extract_pdf", config: {source: "attachments", ` +
        `category: "${body.jurisdiction}.${body.body}.attachment"}} to this source, or drop its ` +
        `redrive_stranded_attachments action if this platform genuinely carries no per-item ` +
        `attachments.`,
    );
  }
}

export function listAttachmentPipelineViolations(
  body: RegisteredBody,
): readonly string[] {
  const key = `${body.jurisdiction}.${body.body}`;
  const sources = body.meetingSources ?? [];
  const hasIngest = sources.some((s) =>
    s.actions.some((a) => a.type === "ingest_meeting"),
  );

  const hasAttachmentExtract = sources.some((s) =>
    s.actions.some(
      (a) => a.type === "extract_pdf" && a.config["source"] === "attachments",
    ),
  );
  const violations: string[] = [];

  collectRedriveWithoutSubmitCapability(body, sources, violations);

  if (!hasIngest || !hasAttachmentExtract) return Object.freeze(violations);
  let linkSatisfied = false;
  let redriveSatisfied = false;

  for (const source of sources) {
    for (const action of source.actions) {
      if (
        action.type !== "link_meeting_documents" &&
        action.type !== "redrive_stranded_attachments"
      ) {
        continue;
      }
      const slug = action.config["bodySlug"];
      const jur = action.config["jurisdiction"];
      if (slug !== body.body || jur !== body.jurisdiction) {
        violations.push(
          `${key}: watcher "${source.watcherName}" declares ${action.type} ` +
            `with config {bodySlug: ${JSON.stringify(slug)}, jurisdiction: ${JSON.stringify(jur)}} ` +
            `which does not match the body — expected {bodySlug: "${body.body}", jurisdiction: "${body.jurisdiction}"}`,
        );
        continue;
      }
      if (action.type === "link_meeting_documents") {
        linkSatisfied = true;
        continue;
      }
      const cap = action.config["maxReopensPerRun"];
      const parsed = Number.parseInt(cap ?? "", 10);
      if (
        cap === undefined ||
        !Number.isFinite(parsed) ||
        parsed <= 0 ||
        String(parsed) !== cap
      ) {
        violations.push(
          `${key}: watcher "${source.watcherName}" declares redrive_stranded_attachments ` +
            `with maxReopensPerRun ${JSON.stringify(cap)} — the flood cap must be a ` +
            `positive-integer string (e.g. "25").`,
        );
        continue;
      }
      redriveSatisfied = true;
    }
  }

  if (!linkSatisfied) {
    violations.push(
      `${key} ingests meetings and extracts attachment documents but declares no ` +
        `link_meeting_documents action — completed extractions would never fill ` +
        `mtg_attachments.vault_doc_id. Fix: add {type: "link_meeting_documents", config: ` +
        `{bodySlug: "${body.body}", jurisdiction: "${body.jurisdiction}"}} to one of its ` +
        `meetingSources[].actions.`,
    );
  }
  if (!redriveSatisfied) {
    violations.push(
      `${key} ingests meetings and extracts attachment documents but declares no ` +
        `redrive_stranded_attachments action — submit-failure-stranded attachments on ` +
        `settled meetings would never converge (the PM-98 IUSD/OC-San class). Fix: add ` +
        `{type: "redrive_stranded_attachments", config: {bodySlug: "${body.body}", ` +
        `jurisdiction: "${body.jurisdiction}", maxReopensPerRun: "25"}} to one of its ` +
        `meetingSources[].actions.`,
    );
  }

  return Object.freeze(violations);
}

export function assertAttachmentPipeline(body: RegisteredBody): void {
  const violations = listAttachmentPipelineViolations(body);
  if (violations.length > 0) {
    throw new Error(`assertAttachmentPipeline: ${violations.join("\n")}`);
  }
}
