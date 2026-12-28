import {
  tryParseJson,
  tryRecord,
  tryString,
} from "./validation/decode-result.js";

export class HttpStatusError extends Error {
  public readonly status: number;

  public readonly body: string;

  public constructor(message: string, status: number, body: string) {
    super(message);
    this.name = "HttpStatusError";
    this.status = status;
    this.body = body;
  }
}

export function isUpstreamContentTerminal(reason: unknown): boolean {
  if (!(reason instanceof HttpStatusError)) {
    return false;
  }
  if (reason.status === 413) {
    return true;
  }
  if (isUpstreamDocumentGone(reason)) {
    return true;
  }
  if (reason.status === 400) {
    return (
      reason.body.includes("Unsupported Content-Type") ||
      reason.body.includes("Unsupported format") ||
      reason.body.includes("exceeds")
    );
  }
  return false;
}

const UPSTREAM_GONE_ERROR_TYPE = "UpstreamDocumentGoneError";

export function isUpstreamDocumentGone(reason: unknown): boolean {
  return _errorBodyTypeUnderStatus(reason, 400) === UPSTREAM_GONE_ERROR_TYPE;
}

const MEETING_PROVENANCE_CONFLICT_ERROR_TYPE = "MeetingProvenanceConflictError";

export function isMeetingProvenanceConflict(reason: unknown): boolean {
  return (
    _errorBodyTypeUnderStatus(reason, 409) === MEETING_PROVENANCE_CONFLICT_ERROR_TYPE
  );
}

function _errorBodyTypeUnderStatus(reason: unknown, status: number): string | null {
  if (!(reason instanceof HttpStatusError)) {
    return null;
  }
  if (reason.status !== status) {
    return null;
  }
  const parsed = tryParseJson(reason.body, "error body");
  if (!parsed.ok) {
    return null;
  }
  const record = tryRecord(parsed.value, "error body");
  if (!record.ok) {
    return null;
  }
  const errorType = tryString(record.value["type"], "error body type");
  return errorType.ok ? errorType.value : null;
}
