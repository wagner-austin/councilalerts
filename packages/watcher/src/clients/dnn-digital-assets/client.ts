import type { HttpClient, MeetingPlatformClient } from "@councilalerts/shared";
import { cookieHeaderFromSetCookies, MeetingPlatform } from "@councilalerts/shared";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import { fetchMinutesOpenedOn, fetchPrintedAgenda } from "../printed-agenda.js";
import { requireOk } from "../require-ok.js";

import { decodeDnnFileUrl, decodeDnnFolderContent } from "./folders.js";
import type { DnnItem } from "./folders.js";
import { parseDnnModulePage } from "./page.js";
import type { DnnModulePage } from "./page.js";

export interface DnnFile {

  readonly id: number;

  readonly name: string;

  readonly folders: readonly string[];
}

export interface DnnPageFiles {
  readonly page: DnnModulePage;
  readonly files: readonly DnnFile[];
}

export interface DnnDigitalAssetsClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.DnnDigitalAssets;

  openPage(pageUrl: string): Promise<DnnModulePage>;

  walkFiles(page: DnnModulePage): Promise<readonly DnnFile[]>;

  walkBody(pageUrl: string): Promise<readonly DnnPageFiles[]>;

  fileUrl(page: DnnModulePage, fileId: number): Promise<string>;

  readAgenda(agendaUrl: string): Promise<PrintedAgenda>;

  readMinutesDay(minutesUrl: string, days: ReadonlySet<string>): Promise<string | null>;
}

const FOLDER_CONTENT_PATH = "/API/DigitalAssets/ContentService/GetFolderContent";

const FILE_URL_PATH = "/API/DigitalAssets/ContentService/GetUrl";

const REQUEST_FAILED = "DNN Digital Assets request failed";

export function createRealDnnDigitalAssetsClient(city: string, http: HttpClient): DnnDigitalAssetsClient {
  const call = async (page: DnnModulePage, path: string, payload: Record<string, unknown>): Promise<unknown> => {
    const url = new URL(path, page.pageUrl).toString();
    const response = await http.post(url, {
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        moduleid: page.moduleId,
        tabid: page.tabId,
        requestverificationtoken: page.token,
        cookie: page.cookie,
      },
      body: JSON.stringify(payload),
    });
    return JSON.parse(requireOk(response, REQUEST_FAILED, `${path} ${JSON.stringify(payload)}`).body);
  };
  const listFolder = async (page: DnnModulePage, folderId: number): Promise<readonly DnnItem[]> =>
    decodeDnnFolderContent(
      await call(page, FOLDER_CONTENT_PATH, { folderId, startIndex: 0, numItems: 1000, sortExpression: "ItemName ASC" }),
      folderId,
    );
  const walk = async (page: DnnModulePage, folderId: number, folders: readonly string[], out: DnnFile[]): Promise<void> => {
    for (const item of await listFolder(page, folderId)) {
      if (item.isFolder) {
        await walk(page, item.id, [...folders, item.name], out);
      } else {
        out.push({ id: item.id, name: item.name, folders });
      }
    }
  };
  const openPage = async (pageUrl: string): Promise<DnnModulePage> => {
    const response = requireOk(await http.get(pageUrl, { headers: { accept: "text/html" } }), REQUEST_FAILED, pageUrl);
    return parseDnnModulePage(response.body, cookieHeaderFromSetCookies(response.setCookies), pageUrl);
  };
  const walkFiles = async (page: DnnModulePage): Promise<readonly DnnFile[]> => {
    const out: DnnFile[] = [];
    await walk(page, page.rootFolderId, [], out);
    return Object.freeze(out);
  };
  return {
    platform: MeetingPlatform.DnnDigitalAssets,
    city,
    openPage,
    walkFiles,
    async walkBody(pageUrl: string): Promise<readonly DnnPageFiles[]> {
      const root = await openPage(pageUrl);
      const pages = [root];
      for (const child of root.childPageUrls) {
        pages.push(await openPage(child));
      }
      const walked: DnnPageFiles[] = [];
      for (const page of pages) {
        walked.push({ page, files: await walkFiles(page) });
      }
      return Object.freeze(walked);
    },
    async fileUrl(page: DnnModulePage, fileId: number): Promise<string> {
      return new URL(decodeDnnFileUrl(await call(page, FILE_URL_PATH, { fileId }), fileId), page.pageUrl).toString();
    },
    readAgenda: (agendaUrl: string): Promise<PrintedAgenda> => fetchPrintedAgenda(http, agendaUrl),
    readMinutesDay: (minutesUrl: string, days: ReadonlySet<string>): Promise<string | null> =>
      fetchMinutesOpenedOn(http, minutesUrl, days),
  };
}
