import { requireMatchGroup } from "@councilalerts/shared";

export interface DnnModulePage {

  readonly pageUrl: string;

  readonly childPageUrls: readonly string[];

  readonly token: string;

  readonly moduleId: string;

  readonly tabId: string;

  readonly rootFolderId: number;

  readonly cookie: string;
}

const TOKEN = /<input name="__RequestVerificationToken" type="hidden" value="([^"]+)"/;
const MODULE_ID = /"moduleId":"(\d+)"/;
const TAB_ID = /sf_tabId`:`(\d+)`/;
const ROOT_FOLDER = /"nodeData":\[\{"value":"(\d+)"/;

function marker(html: string, pattern: RegExp, what: string, pageUrl: string): string {
  const match = pattern.exec(html);
  if (match === null) {
    throw new Error(`DNN_PAGE_MALFORMED: ${pageUrl} carries no ${what}`);
  }
  return requireMatchGroup(match, 1);
}

const HREF = /href="([^"]+)"/g;

function childPages(html: string, pageUrl: string): readonly string[] {
  const page = new URL(pageUrl);
  const prefix = `${page.pathname.replace(/\/$/, "")}/`;
  const children = [...html.matchAll(HREF)]
    .map((match) => new URL(requireMatchGroup(match, 1), page))
    .filter(
      (url) =>
        url.origin === page.origin &&
        url.pathname.startsWith(prefix) &&
        url.pathname.length > prefix.length &&
        url.search === "" &&
        url.hash === "",
    )
    .map((url) => url.toString());
  return Object.freeze([...new Set(children)]);
}

export function parseDnnModulePage(html: string, cookie: string, pageUrl: string): DnnModulePage {
  if (cookie === "") {
    throw new Error(`DNN_PAGE_MALFORMED: ${pageUrl} set no cookie for its antiforgery token to pair with`);
  }
  return {
    pageUrl,
    childPageUrls: childPages(html, pageUrl),
    token: marker(html, TOKEN, "antiforgery token", pageUrl),
    moduleId: marker(html, MODULE_ID, "module id", pageUrl),
    tabId: marker(html, TAB_ID, "tab id", pageUrl),
    rootFolderId: Number(marker(html, ROOT_FOLDER, "folder tree", pageUrl)),
    cookie,
  };
}
