import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
} from "../download-access.js";
import type { AttachmentKind } from "./attachment-kind.js";
import type { PageSpan } from "./page-span.js";

export interface ParsedAttachment {
  readonly url: string;
  readonly title: string;
  readonly attachmentType: AttachmentKind;
  readonly content: string | null;
  readonly vaultDocId: string | null;

  readonly pages: PageSpan | null;
  readonly downloadAccess: DownloadAccessOpen | DownloadAccessHeaders;
}

export function freshAttachment(
  file: Pick<ParsedAttachment, "url" | "title" | "attachmentType" | "downloadAccess">,
  pages: PageSpan | null = null,
): ParsedAttachment {
  return Object.freeze({
    url: file.url,
    title: file.title,
    attachmentType: file.attachmentType,
    content: null,
    vaultDocId: null,
    pages,
    downloadAccess: file.downloadAccess,
  });
}
