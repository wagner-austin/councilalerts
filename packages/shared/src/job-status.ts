export enum JobStatus {
  Queued = "queued",
  Processing = "processing",
  Completed = "completed",
  Failed = "failed",
}

export enum ExtractJobStatus {
  Queued = "queued",
  Processing = "processing",
  Completed = "completed",
  Failed = "failed",
  CompletedEmpty = "completed_empty",
  Parked = "parked",
}

export enum TranscribeJobStatus {
  Queued = "queued",
  Processing = "processing",
  Completed = "completed",
  Failed = "failed",
  CompletedEmpty = "completed_empty",
  CompletedNoAudio = "completed_no_audio",
  FailedUnfetchable = "failed_unfetchable",
}

export enum TerminalCompletedStatus {
  Completed = "completed",
  CompletedEmpty = "completed_empty",
  CompletedNoAudio = "completed_no_audio",
}

export const POISON_PILL_ERROR_TEMPLATE: string =
  "poison-pill: attempt_count {attempt_count} reached max_attempts {max_attempts} without success";

const _POISON_PILL_ERROR_RE: RegExp = new RegExp(
  POISON_PILL_ERROR_TEMPLATE.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&",
  )
    .replace("\\{attempt_count\\}", "\\d+")
    .replace("\\{max_attempts\\}", "\\d+"),
);

export function formatPoisonPillError(
  attemptCount: number,
  maxAttempts: number,
): string {
  return POISON_PILL_ERROR_TEMPLATE.replace(
    "{attempt_count}",
    String(attemptCount),
  ).replace("{max_attempts}", String(maxAttempts));
}

export function isPoisonPillError(error: string): boolean {
  return _POISON_PILL_ERROR_RE.test(error);
}

export const DOWNLOAD_TOO_LARGE_PREFIX: string =
  "Response body exceeds max_bytes=";

export const LASERFICHE_RENDER_UNFINISHED_PREFIX: string = "LASERFICHE_PDF_TIMEOUT: ";

export const UPSTREAM_GONE_PREFIX: string =
  "Upstream reports the document is gone (HTTP ";

export const UNSUPPORTED_FORMAT_PREFIX: string = "Cannot ingest ";

export enum ExtractFailureClass {

  PoisonPill = "poison_pill",

  DownloadTooLarge = "download_too_large",

  UpstreamGone = "upstream_gone",

  UnsupportedFormat = "unsupported_format",

  Transient = "transient",
}

export function classifyExtractFailure(error: string): ExtractFailureClass {
  if (isPoisonPillError(error)) return ExtractFailureClass.PoisonPill;
  if (error.includes(DOWNLOAD_TOO_LARGE_PREFIX)) {
    return ExtractFailureClass.DownloadTooLarge;
  }
  if (error.includes(UPSTREAM_GONE_PREFIX)) return ExtractFailureClass.UpstreamGone;
  if (error.includes(UNSUPPORTED_FORMAT_PREFIX)) {
    return ExtractFailureClass.UnsupportedFormat;
  }
  return ExtractFailureClass.Transient;
}
