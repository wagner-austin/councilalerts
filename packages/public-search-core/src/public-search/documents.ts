import { isServablePortalCategory, isWithinPublicPortalWindow } from "@councilalerts/public-portal";
import type {
  Document,
} from "../archive-types.js";
import type {
  PublicSearchReads,
} from "../reads.js";
import type {
  PublicDocumentPagesParams,
} from "../public-search-types.js";
import type {
  PublicDocumentPagesResponseJson,
} from "../public-search-types/documents.js";
import {
  encodePublicDocumentPagesResponse,
} from "../public-search-types/documents.js";

export async function handlePublicDocumentPages<Pool>(
  hooks: PublicSearchReads<Pool>,
  params: PublicDocumentPagesParams,
): Promise<PublicDocumentPagesResponseJson> {
  const pool = hooks.getPool();

  const resolved = await resolvePublishableDocument(hooks, pool, params.documentId);

  const result = await hooks.readDocumentPages(
    pool,
    resolved.servedId,
    params.offset,
    params.limit,
  );

  return encodePublicDocumentPagesResponse(
    resolved.doc,
    result.rows,
    result.total,
    params.offset,
    params.limit,
    resolved.redirectedFrom,
  );
}

interface ResolvedPublicDocument {
  readonly doc: Document;

  readonly servedId: string;

  readonly redirectedFrom: string | undefined;
}

async function resolvePublishableDocument<Pool>(
  hooks: PublicSearchReads<Pool>,
  pool: Pool,
  documentId: string,
): Promise<ResolvedPublicDocument> {
  const doc = await hooks.getDocumentById(pool, documentId);
  if (doc !== undefined) {
    if (!isPublishableDocument(doc)) {
      throw new Error("document not found");
    }
    return { doc, servedId: documentId, redirectedFrom: undefined };
  }

  const redirect = await hooks.getDocumentRedirect(
    pool,
    documentId,
  );
  if (redirect?.canonicalId === undefined) {
    throw new Error("document not found");
  }
  const canonical = await hooks.getDocumentById(
    pool,
    redirect.canonicalId,
  );
  if (canonical === undefined || !isPublishableDocument(canonical)) {
    throw new Error("document not found");
  }
  return {
    doc: canonical,
    servedId: redirect.canonicalId,
    redirectedFrom: documentId,
  };
}

function isPublishableDocument(doc: Document): boolean {
  return isServablePortalCategory(doc.category) && isWithinPublicPortalWindow(doc.meetingDate);
}
