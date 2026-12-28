import { AttachmentKind } from "@councilalerts/civic-sources";
import { isMember } from "@councilalerts/shared";
import type {
  ParsedItem,
} from "../../parsers/registry.js";

const ATTACHMENT_TYPE_METADATA_KEY = "attachmentType";

const NON_PDF_ATTACHMENT_KINDS: ReadonlySet<AttachmentKind> = new Set<AttachmentKind>(
  [AttachmentKind.Audio, AttachmentKind.Video],
);

const NON_PDF_URL_PATTERNS: readonly RegExp[] = Object.freeze([

  /^https?:\/\/(?:[a-z0-9-]+\.)?(?:zoom\.us|zoomgov\.com)\//i,
]);

export interface ExtractSkipReasonAttachmentKind {
  readonly reason: "non_pdf_attachment_kind";
  readonly attachmentKind: AttachmentKind;
}

export interface ExtractSkipReasonUrlPattern {
  readonly reason: "non_pdf_url_pattern";
  readonly pattern: string;
}

export function classifyForExtract(
  item: ParsedItem,
): ExtractSkipReasonAttachmentKind | ExtractSkipReasonUrlPattern | undefined {
  const raw = item.metadata[ATTACHMENT_TYPE_METADATA_KEY];
  if (raw !== undefined && isMember(raw, AttachmentKind) && NON_PDF_ATTACHMENT_KINDS.has(raw)) {
    return Object.freeze({
      reason: "non_pdf_attachment_kind",
      attachmentKind: raw,
    });
  }
  for (const pattern of NON_PDF_URL_PATTERNS) {
    if (pattern.test(item.url)) {
      return Object.freeze({
        reason: "non_pdf_url_pattern",
        pattern: pattern.source,
      });
    }
  }
  return undefined;
}

export function formatExtractSkipError(
  reason: ExtractSkipReasonAttachmentKind | ExtractSkipReasonUrlPattern,
): string {
  if (reason.reason === "non_pdf_attachment_kind") {
    return (
      `skipped: non-PDF attachment (attachmentType=${reason.attachmentKind}), ` +
      `not OCR-eligible`
    );
  }
  return `skipped: non-PDF URL (pattern=${reason.pattern}), not OCR-eligible`;
}
