import { expect, it } from "vitest";

import {
  folderDocumentKey,
  folderDocumentOwner,
} from "../../../src/clients/laserfiche-portal/folder-assignment.js";
import {
  expandLaserficheFolderLinks,
} from "../../../src/clients/laserfiche-portal/folder-links.js";
import {
  makeHeadersDownloadAccess,
  OPEN_DOWNLOAD_ACCESS,
  AttachmentKind,
} from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";

const ROOT = "https://lfweblink.westminster-ca.gov/WebLink";
const FOLDER = `${ROOT}/Browse.aspx?id=2505098&repo=CityofWestminster`;

const ACCESS = makeHeadersDownloadAccess({ Referer: `${ROOT}/Browse.aspx?dbid=0&repo=CityofWestminster` });

function attachment(url: string, title: string): ParsedAttachment {
  return { url, title, attachmentType: AttachmentKind.Other, content: null, vaultDocId: null,
    pages: null, downloadAccess: OPEN_DOWNLOAD_ACCESS };
}

function item(number: string, attachments: readonly ParsedAttachment[] = []): ParsedAgendaItem {
  return { number, attachments, title: `Item ${number}`, section: null, action: null, description: null };
}

it("deduplicates reassigned records across repeated folder links without moving direct records", async () => {
  const direct = attachment("https://example.org/report.pdf", "Direct first");
  const result = await expandLaserficheFolderLinks([
    item("2.", [attachment(FOLDER, "Comments"), attachment(FOLDER, "Again")]),
    item("04.01", [direct]), item("5A"),
  ], async () => [
    { name: "4.1 Withdrawn report", url: `${ROOT}/DocView.aspx?id=4&repo=CityofWestminster`, downloadAccess: ACCESS },
    { name: "5a. Report", url: `${ROOT}/DocView.aspx?id=5&repo=CityofWestminster`, downloadAccess: ACCESS },
    { name: "Unnumbered comments", url: `${ROOT}/DocView.aspx?id=6&repo=CityofWestminster`, downloadAccess: ACCESS },
    { name: "9.9 Unmatched exhibit", url: `${ROOT}/DocView.aspx?id=7&repo=CityofWestminster`, downloadAccess: ACCESS },
  ]);
  expect(result.map((row) => row.attachments.map((entry) => entry.title))).toEqual([
    ["Unnumbered comments", "9.9 Unmatched exhibit"], ["Direct first", "4.1 Withdrawn report"], ["5a. Report"],
  ]);
  expect(result[1]?.attachments[0]).toBe(direct);
});

it("refuses ambiguous printed numbers and keeps distinct decimal components", () => {
  expect(() => folderDocumentOwner("5.01 Report", [item("05.01"), item("5.1")], 0)).toThrow("LASERFICHE_FOLDER_ITEM_AMBIGUOUS: 5.01 Report");
  expect(folderDocumentOwner("5.10 Report", [item("5.1"), item("5.10")], 0)).toBe(1);
  expect(folderDocumentOwner("Exhibit 5.10", [item("5.1"), item("5.10")], 0)).toBe(0);
  expect(folderDocumentOwner("9.10 Report", [item("5.1"), item("5.10")], 0)).toBe(0);
});

it("canonicalizes only explicit repository viewer aliases", () => {
  const canonical = `${ROOT}/DocView.aspx?id=1&repo=CityofWestminster`;
  expect(folderDocumentKey(`${ROOT}/DocView.aspx?repo=CityofWestminster&dbid=0&id=1`)).toBe(canonical);
  expect(folderDocumentKey(canonical)).toBe(canonical);
  expect(folderDocumentKey(`${canonical}&dbid=2`)).toBe(`${ROOT}/DocView.aspx?dbid=2&id=1&repo=CityofWestminster`);
  for (const url of [
    `${ROOT}/ElectronicFile.aspx?docid=1&dbid=0&repo=CityofWestminster`,
    `${ROOT}/DocView.aspx?id=1`, `${ROOT}/DocView.aspx?repo=CityofWestminster`,
    `${ROOT}/DocView.aspx?id=bad&repo=CityofWestminster`,
  ]) {
    expect(folderDocumentKey(url)).toBe(url);
  }
});

it("propagates listing failure and makes no request for an empty agenda", async () => {
  const failure = new Error("CAPTURED_PORTAL_FAILURE");
  const read = async (): Promise<never> => { throw failure; };
  await expect(expandLaserficheFolderLinks([item("2", [attachment(FOLDER, "Comments")])], read)).rejects.toBe(failure);
  expect(await expandLaserficheFolderLinks([], read)).toEqual([]);
});
