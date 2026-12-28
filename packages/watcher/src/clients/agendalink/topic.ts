import { requireRecord, requireString } from "@councilalerts/shared";
import { decodeAgendaLinkFiles } from "./files.js";
import type { AgendaLinkFile } from "./files.js";

export interface AgendaLinkTopicDocuments {

  readonly report: string | null;

  readonly files: readonly AgendaLinkFile[];
}

export function decodeAgendaLinkTopic(raw: unknown): AgendaLinkTopicDocuments {
  const r = requireRecord(raw, "topic");
  const field = `topic ${requireString(r["_id"], "topic._id")}`;
  const report = r["actionPdfUrl"];
  return Object.freeze({
    report: report === undefined ? null : requireString(report, `${field}.actionPdfUrl`),
    files: decodeAgendaLinkFiles(r["attachments"], `${field}.attachments`),
  });
}
