import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import {
  cookieHeaderFromSetCookies,
  isPdfBytes,
  MeetingPlatform,
  openPdf,
  requireRecord,
  requireArrayOf,
  requireNumber,
} from "@councilalerts/shared";
import { NO_PRINTED_AGENDA } from "../../parsers/agenda-pdf/printed-notice.js";
import { readPageText } from "../../parsers/agenda-pdf/lines.js";
import { readingEachScan, readingEveryPage } from "../../parsers/agenda-pdf/ocr-pages.js";
import { makeHeadersDownloadAccess } from "@councilalerts/civic-sources";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import type { ExtractClient, DownloadAccessHeaders } from "@councilalerts/civic-sources";
import { fetchOkBytes, readPrintedAgendaFile, readPrintedScanBytes } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";
import { readWafFile } from "../waf-file.js";

import { decodeLaserficheListing } from "./listing.js";
import type { LaserficheEntry } from "./listing.js";
import { clipPlayerLandedOn, firstLinkOf, granicusClipPlayerOf } from "./video-link.js";

export interface LaserficheDocument {

  readonly entry: LaserficheEntry;

  readonly folderId: number;

  readonly folders: readonly string[];
}

export interface LaserfichePortalClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.LaserfichePortal;

  listFolder(folderId: number): Promise<readonly LaserficheEntry[]>;

  walkDocuments(folderId: number): Promise<readonly LaserficheDocument[]>;

  documentUrl(entry: LaserficheEntry): string;

  readonly documentAccess: DownloadAccessHeaders;

  folderUrl(folderId: number): string;

  entryPagePixels(entryId: number): Promise<readonly number[]>;

  readAgenda(entry: LaserficheEntry): Promise<PrintedAgenda>;

  readFirstPage(entry: LaserficheEntry): Promise<string>;

  readRecording(entry: LaserficheEntry): Promise<string>;
}

const LISTING_PATH = "/FolderListingService.aspx/GetFolderListing2";

const PAGE_SIZE = 200;

const DOCUMENT_INFO_PATH = "/DocumentService.aspx/GetBasicDocumentInfo";

export function decodeEntryPagePixels(raw: unknown, entryId: number): readonly number[] {
  const field = `GetBasicDocumentInfo(${String(entryId)})`;
  const data = requireRecord(requireRecord(raw, field)["data"], `${field}.data`);
  const pageCount = requireNumber(data["pageCount"], `${field}.data.pageCount`);
  const slots =
    data["pageInfos"] === null
      ? []
      : requireArrayOf(data["pageInfos"], `${field}.data.pageInfos`, (slot, slotField) => {
        if (slot === null) {
          return null;
        }
        const page = requireRecord(slot, slotField);
        return {
          number: requireNumber(page["pageNum"], `${slotField}.pageNum`),
          pixels:
              requireNumber(page["imageWidth"], `${slotField}.imageWidth`) *
              requireNumber(page["imageHeight"], `${slotField}.imageHeight`),
        };
      });
  const pixels = new Map<number, number>();
  for (const slot of slots) {
    if (slot !== null) {
      pixels.set(slot.number, slot.pixels);
    }
  }
  const ordered: number[] = [];
  for (let number = 1; number <= pageCount; number += 1) {
    const pagePixels = pixels.get(number);
    if (pagePixels === undefined) {
      throw new Error(`${field} counts ${String(pageCount)} pages and lists no page ${String(number)}`);
    }
    ordered.push(pagePixels);
  }
  if (pixels.size !== ordered.length) {
    throw new Error(`${field} counts ${String(pageCount)} pages and lists ${String(pixels.size)}`);
  }
  return Object.freeze(ordered);
}

export function createRealLaserfichePortalClient(
  city: string,
  baseUrl: string,
  repo: string,
  http: HttpClient,
  files: Pick<ExtractClient, "fetchWafFile">,
  sleep: (ms: number) => Promise<void>,
): LaserfichePortalClient {
  const route = (path: string, query: Record<string, string>): string =>
    `${baseUrl}${path}?${new URLSearchParams(query).toString()}`;
  const documentAccess = makeHeadersDownloadAccess({ Referer: route("/Browse.aspx", { dbid: "0", repo }) });
  const listFolder = async (folderId: number): Promise<readonly LaserficheEntry[]> => {
    const entries: LaserficheEntry[] = [];
    let session = "";
    for (;;) {
      const start = entries.length;
      const response = await http.post(`${baseUrl}${LISTING_PATH}`, {
        headers: {
          ...documentAccess.headers,
          "content-type": "application/json",
          accept: "application/json",
          ...(start === 0 ? {} : { cookie: session }),
        },
        body: JSON.stringify({
          repoName: repo,
          folderId,
          getNewListing: start === 0,
          start,
          end: start + PAGE_SIZE,
          sortColumn: "",
          sortAscending: true,
        }),
      });
      requireOk(response, "Laserfiche portal request failed", `folder ${String(folderId)}`);
      if (start === 0) {
        session = cookieHeaderFromSetCookies(response.setCookies);
      }
      const page = decodeLaserficheListing(JSON.parse(response.body), folderId);
      entries.push(...page.entries);
      if (entries.length >= page.total) {
        return Object.freeze(entries);
      }
      if (page.entries.length === 0) {
        throw new Error(
          `LASERFICHE_LISTING_TRUNCATED: folder ${String(folderId)} answered ${String(start)} of ${String(page.total)} entries`,
        );
      }
    }
  };
  const documentUrl = (entry: LaserficheEntry): string =>
    entry.isElectronic
      ? route("/ElectronicFile.aspx", { docid: String(entry.id), dbid: "0", repo })
      : route("/DocView.aspx", { id: String(entry.id), repo });
  const fetchDocument = (url: string): Promise<Uint8Array> => fetchOkBytes(http, url, { headers: documentAccess.headers });
  const walk = async (folderId: number, folders: readonly string[], out: LaserficheDocument[], ancestors: ReadonlySet<number>): Promise<void> => {
    if (ancestors.has(folderId)) {
      throw new Error(`LASERFICHE_FOLDER_CYCLE: folder ${String(folderId)} appears twice in its ancestry`);
    }
    const path = new Set([...ancestors, folderId]);
    for (const entry of await listFolder(folderId)) {
      if (entry.isFolder) {
        await walk(entry.id, [...folders, entry.name], out, path);
      } else {
        out.push({ entry, folderId, folders });
      }
    }
  };
  return {
    platform: MeetingPlatform.LaserfichePortal,
    city,
    listFolder,
    async walkDocuments(folderId: number): Promise<readonly LaserficheDocument[]> {
      const out: LaserficheDocument[] = [];
      await walk(folderId, [], out, new Set());
      return Object.freeze(out);
    },
    documentUrl,
    documentAccess,
    folderUrl(folderId: number): string {
      return route("/Browse.aspx", { id: String(folderId), repo });
    },
    async entryPagePixels(entryId: number): Promise<readonly number[]> {
      const response = await http.post(`${baseUrl}${DOCUMENT_INFO_PATH}`, {
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          "x-lf-suppress-login-redirect": "1",
        },
        body: JSON.stringify({ repoName: repo, entryId }),
      });
      requireOk(response, "Laserfiche portal request failed", `entry ${String(entryId)}`);
      return decodeEntryPagePixels(JSON.parse(response.body), entryId);
    },
    async readAgenda(entry: LaserficheEntry): Promise<PrintedAgenda> {
      const url = documentUrl(entry);
      if (entry.isElectronic) {
        return readPrintedAgendaFile(await fetchDocument(url), url);
      }
      const rendered = await readWafFile(files, url, sleep, (): null => null);
      return isPdfBytes(rendered) ? readPrintedScanBytes(rendered, url) : NO_PRINTED_AGENDA;
    },
    async readFirstPage(entry: LaserficheEntry): Promise<string> {
      const url = documentUrl(entry);
      const bytes = entry.isElectronic ? await fetchDocument(url) : await readWafFile(files, url, sleep, (): null => null);
      if (!isPdfBytes(bytes)) {
        return "";
      }
      const opened = await openPdf(bytes);
      const pdf = entry.isElectronic ? readingEachScan(opened, bytes) : readingEveryPage(opened, bytes, 1);
      try {
        return await readPageText(pdf, 1);
      } finally {
        await pdf.close();
      }
    },
    async readRecording(entry: LaserficheEntry): Promise<string> {
      const named = `entry ${String(entry.id)} "${entry.name}"`;
      const link = firstLinkOf(new TextDecoder("utf-8").decode(await fetchDocument(documentUrl(entry))));
      if (link === null) {
        throw new Error(`LASERFICHE_VIDEO_LINK_EMPTY: ${named} links nothing`);
      }
      const direct = granicusClipPlayerOf(link);
      if (direct !== null) {
        return direct;
      }
      const landed = await http.get(link);
      if (landed.status !== 200) {
        throw new Error(`LASERFICHE_VIDEO_LINK_FAILED: ${named} links ${link}, which answered HTTP ${String(landed.status)}`);
      }
      const player = clipPlayerLandedOn(link, landed.url);
      if (player === null) {
        throw new Error(`LASERFICHE_VIDEO_LINK_UNKNOWN: ${named} links ${link}, which opens no clip's player (it answered from ${landed.url})`);
      }
      return player;
    },
  };
}
