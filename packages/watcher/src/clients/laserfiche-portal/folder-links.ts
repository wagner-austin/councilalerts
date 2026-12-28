import { realSleep, requireIndex, requireMatchGroup } from "@councilalerts/shared";
import type { HttpClient } from "@councilalerts/shared";
import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
  ParsedAgendaItem,
  ParsedAttachment,
  ExtractClient,
} from "@councilalerts/civic-sources";
import { freshAttachment } from "@councilalerts/civic-sources";
import { classifyAttachment } from "../../parsers/meeting/attachment-kind.js";
import { createRealLaserfichePortalClient } from "./client.js";
import { folderDocumentKey, folderDocumentOwner } from "./folder-assignment.js";

export interface LaserficheFolderLink {

  readonly root: string;

  readonly folderId: number;

  readonly repo: string;
}

export interface LaserficheFolderDocument {

  readonly name: string;

  readonly url: string;

  readonly downloadAccess: DownloadAccessOpen | DownloadAccessHeaders;
}

export interface LaserficheFolderReader {
  (link: LaserficheFolderLink): Promise<readonly LaserficheFolderDocument[]>;
}

const BROWSE_PAGE = /^(https?:\/\/[^?#]+)\/Browse\.aspx$/i;

const ENTRY_ID = /^\d+$/;

export function laserficheFolderLink(url: string): LaserficheFolderLink | null {
  const query = url.indexOf("?");
  const page = BROWSE_PAGE.exec(query < 0 ? url : url.slice(0, query));
  if (page === null) {
    return null;
  }
  const params = new URLSearchParams(query < 0 ? "" : url.slice(query + 1));
  const id = params.get("id");
  const repo = params.get("repo");
  if (id === null || !ENTRY_ID.test(id) || repo === null || repo === "") {
    return null;
  }
  return { root: requireMatchGroup(page, 1), folderId: Number(id), repo };
}

export function laserficheFolderReader(
  city: string,
  http: HttpClient,
  files: Pick<ExtractClient, "fetchWafFile">,
): LaserficheFolderReader {
  return async (link) => {
    const client = createRealLaserfichePortalClient(city, link.root, link.repo, http, files, realSleep);
    const documents = await client.walkDocuments(link.folderId);
    return documents.map((document) => ({
      name: document.entry.name,
      url: client.documentUrl(document.entry),
      downloadAccess: client.documentAccess,
    }));
  };
}

export async function expandLaserficheFolderLinks(
  items: readonly ParsedAgendaItem[],
  read: LaserficheFolderReader,
): Promise<readonly ParsedAgendaItem[]> {
  const direct = new Set(items.flatMap((item) => item.attachments
    .filter((attachment) => laserficheFolderLink(attachment.url) === null)
    .map((attachment) => folderDocumentKey(attachment.url))));
  const placed = items.map((): ParsedAttachment[] => []);
  const reassigned = items.map((): ParsedAttachment[] => []);
  const assigned = items.map(() => new Set<string>());
  for (const [owner, item] of items.entries()) {
    for (const attachment of item.attachments) {
      const link = laserficheFolderLink(attachment.url);
      if (link === null) {
        requireIndex(placed, owner, "folder attachment owner").push(attachment);
        continue;
      }
      for (const document of await read(link)) {
        const key = folderDocumentKey(document.url);
        if (direct.has(key)) {
          continue;
        }
        const target = folderDocumentOwner(document.name, items, owner);
        const seen = requireIndex(assigned, target, "folder attachment target");
        if (seen.has(key)) {
          continue;
        }
        const destination = requireIndex(target === owner ? placed : reassigned, target, "folder attachment placement");
        destination.push(freshAttachment({
          url: document.url,
          title: document.name,
          attachmentType: classifyAttachment(document.name, document.url),
          downloadAccess: document.downloadAccess,
        }));
        seen.add(key);
      }
    }
  }
  return items.map((item, index) => ({
    ...item,
    attachments: [
      ...requireIndex(placed, index, "folder original item"),
      ...requireIndex(reassigned, index, "folder reassigned item"),
    ],
  }));
}
