import type {
  Document,
  DocumentPage,
} from "../archive-types.js";
import { transcriptNoticeForCategory } from "../transcript-notice.js";

export interface PublicDocumentJson {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly pageCount: number;
  readonly category: string;
  readonly meetingDate: string | null;
  readonly transcriptNotice: string | null;
}

export function encodePublicDocument(doc: Document): PublicDocumentJson {
  return {
    id: doc.id,
    title: doc.title,
    source: doc.source,
    pageCount: doc.pageCount,
    category: doc.category,
    meetingDate: doc.meetingDate,
    transcriptNotice: transcriptNoticeForCategory(doc.category),
  };
}

export interface PublicDocumentPageJson {
  readonly pageNumber: number;
  readonly content: string;
}

export interface PublicDocumentPagesResponseJson {
  readonly document: PublicDocumentJson;
  readonly pages: readonly PublicDocumentPageJson[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;

  readonly redirectedFrom: string | undefined;
}

export function encodePublicDocumentPage(
  page: DocumentPage,
): PublicDocumentPageJson {
  return {
    pageNumber: page.pageNumber,
    content: page.content,
  };
}

export function encodePublicDocumentPagesResponse(
  doc: Document,
  pages: readonly DocumentPage[],
  total: number,
  offset: number,
  limit: number,
  redirectedFrom: string | undefined,
): PublicDocumentPagesResponseJson {
  return {
    document: encodePublicDocument(doc),
    pages: pages.map(encodePublicDocumentPage),
    total,
    offset,
    limit,
    redirectedFrom,
  };
}

