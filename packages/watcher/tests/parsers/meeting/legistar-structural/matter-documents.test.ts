import { describe, expect, it } from "vitest";
import { AttachmentKind, MeetingType, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { NO_PRINTED_AGENDA } from "../../../../src/parsers/agenda-pdf/printed-notice.js";
import type { LegistarMatterAttachment } from "../../../../src/clients/legistar/types.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import type { PrintedAgenda } from "../../../../src/parsers/agenda-pdf/printed-notice.js";

import {
  printedMatterIds,
  projectAttachmentToParsedAttachment,
  projectPrintedItems,
  readMatterDocuments,
} from "../../../../src/parsers/meeting/legistar-structural/matter-documents.js";
import {
  _setClientFactoryForTesting,
  parseLegistarStructural,
} from "../../../../src/parsers/meeting/legistar-structural/orchestrator.js";
import { buildParserContext } from "../../../_test-hooks.js";
import { SOURCE_CONFIG, attachment, event, eventItem, installLegistarFixture, makeFakeClient, matter } from "./_harness.js";

installLegistarFixture();

const AGENDA_URL = "https://fullerton.legistar.com/View.ashx?M=A&ID=856351&GUID=31E36995-066A-4D7E-9B79-C07CE3126CE8";

function gateway(key: number): string {
  return `http://fullerton.legistar.com/gateway.aspx?m=l&id=/matter.aspx?key=${String(key)}`;
}

function link(url: string, title: string): ParsedAttachment {
  return {
    url,
    title,
    attachmentType: AttachmentKind.Other,
    content: null,
    vaultDocId: null,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  };
}

function printedItem(number: string, section: string, title: string, attachments: readonly ParsedAttachment[]): ParsedAgendaItem {
  return { number, title, section, action: null, description: null, attachments };
}

const PRINTED: PrintedAgenda = {
  items: [
    printedItem("1.", "CLOSED SESSION", "CONFERENCE WITH LEGAL COUNSEL - EXISTING LITIGATION", [
      link(gateway(5122), "CONFERENCE WITH LEGAL COUNSEL - EXISTING LITIGATION"),
    ]),
    printedItem("8.", "CONSENT CALENDAR (Items 1 - 8)", "FINAL MAP FOR TRACT NO. 19008 - 751 EAST BASTANCHURY ROAD", [
      link(gateway(5120), "FINAL MAP FOR TRACT NO. 19008"),
    ]),
    printedItem("12.", "REGULAR BUSINESS (Items 9 - 12)", "CITY BOARD / COMMISSION / COMMITTEE STRUCTURE", [
      link(gateway(5227), "CITY BOARD / COMMISSION / COMMITTEE STRUCTURE"),
      link("https://www.cityoffullerton.com/boards", "boards and commissions"),
      link(gateway(5120), "FINAL MAP FOR TRACT NO. 19008"),
    ]),
  ],
  notice: null,
  sitting: null,
  date: null,
  unplaced: null,
};

const REPORT_5120 = attachment(6619, "Staff Report", "https://fullerton.legistar.com/View.ashx?M=F&ID=9105830");
const MAP_5120 = attachment(6620, "Tract Map 19008", "https://fullerton.legistar.com/View.ashx?M=F&ID=9105831");
const REPORT_5227 = attachment(6661, "Staff Report", "https://fullerton.legistar.com/View.ashx?M=F&ID=9109412");

describe("projectAttachmentToParsedAttachment", () => {
  it("classifies + projects a staff-report attachment", () => {
    const a = projectAttachmentToParsedAttachment({
      attachmentId: 1,
      name: "Staff Report",
      hyperlink: "https://x/sr.pdf",
      isHyperlink: false,
    });
    expect(a.attachmentType).toBe("staff_report");
    expect(a.url).toBe("https://x/sr.pdf");
    expect(a.title).toBe("Staff Report");
    expect(a.content).toBe(null);
    expect(a.vaultDocId).toBe(null);
  });
});

describe("readMatterDocuments", () => {
  it("keeps a matter's files alone when one is its staff report, and leads them with its text's report otherwise", async () => {
    const text = attachment(9001, "Staff Report", "https://webapi.legistar.com/v1/fullerton/matters/5227/texts/9001");
    const exhibit = attachment(6662, "Exhibit A", "https://fullerton.legistar.com/View.ashx?M=F&ID=9109413");
    const client = makeFakeClient({
      events: [],
      matters: [],
      attachmentsByMatterId: new Map([
        [5120, [REPORT_5120, MAP_5120]],
        [5227, [exhibit]],
      ]),
      reportsByMatterId: new Map([
        [5120, text],
        [5227, text],
      ]),
    });
    expect(await readMatterDocuments(client, 5120)).toEqual([REPORT_5120, MAP_5120]);
    expect(await readMatterDocuments(client, 5227)).toEqual([text, exhibit]);
    expect(await readMatterDocuments(client, 5122)).toEqual([]);
  });
});

describe("printedMatterIds", () => {
  it("names each matter a printed item links once, in print order, and no other link", () => {
    expect(printedMatterIds(PRINTED)).toEqual([5122, 5120, 5227]);
    expect(printedMatterIds(NO_PRINTED_AGENDA)).toEqual([]);
  });
});

describe("projectPrintedItems", () => {
  const documents = new Map<number, readonly LegistarMatterAttachment[]>([
    [5122, []],
    [5120, [REPORT_5120, MAP_5120]],
    [5227, [REPORT_5227]],
  ]);

  it("gives each item its matters' documents in place of their links, and keeps every other link", () => {
    const items = projectPrintedItems(PRINTED, documents);
    expect(items.map((item) => [item.number, item.section, item.attachments.map((a) => [a.title, a.url])])).toEqual([
      ["1.", "CLOSED SESSION", []],
      ["8.", "CONSENT CALENDAR (Items 1 - 8)", [["Staff Report", REPORT_5120.hyperlink], ["Tract Map 19008", MAP_5120.hyperlink]]],
      [
        "12.",
        "REGULAR BUSINESS (Items 9 - 12)",
        [
          ["Staff Report", REPORT_5227.hyperlink],
          ["boards and commissions", "https://www.cityoffullerton.com/boards"],
          ["Staff Report", REPORT_5120.hyperlink],
          ["Tract Map 19008", MAP_5120.hyperlink],
        ],
      ],
    ]);
    expect(items[1]?.attachments[0]?.attachmentType).toBe(AttachmentKind.StaffReport);
  });

  it("refuses a linked matter the map was not given, rather than reading it as one with no documents", () => {
    expect(() => projectPrintedItems(PRINTED, new Map([[5122, []]]))).toThrow(/documentsByMatterId/);
  });
});

describe("parseLegistarStructural: an event the Web API lists no row for", () => {
  it("reads its print, its items each holding the documents of the matter they link, each matter fetched once", async () => {

    const minutes = attachment(6646, "Minutes - January 19, 2021", "https://fullerton.legistar.com/View.ashx?M=F&ID=9104010");
    const listed = event(1920, "2021-02-02", { agendaFile: AGENDA_URL });
    const client = makeFakeClient({
      events: [listed, event(1879, "2021-04-06")],
      matters: [matter(4931, "APPROVAL OF MINUTES", "2021-01-28")],
      attachmentsByMatterId: new Map([
        [4931, [minutes]],
        [5120, [REPORT_5120, MAP_5120]],
        [5227, [REPORT_5227]],
      ]),
      itemsByEventId: new Map([[1879, [eventItem(24389, { agendaNumber: null, title: "CALL TO ORDER" })]]]),
      printedByAgendaFile: new Map([
        [
          AGENDA_URL,
          {
            items: [
              printedItem("1.", "CONSENT CALENDAR (Items 1 - 8)", "JANUARY 19, 2021 MEETING MINUTES", [
                link(gateway(4931), "JANUARY 19, 2021 MEETING MINUTES"),
              ]),
              ...PRINTED.items,
            ],
            notice: null,
            sitting: null,
            date: null,
            unplaced: ["Attachment 3 - Map.pdf"],
          },
        ],
      ]),
    });
    _setClientFactoryForTesting(() => client);
    const out = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());

    const meeting = out.find((m) => m.date === "2021-02-02");
    expect(meeting?.meetingType).toBe(MeetingType.Regular);
    expect(meeting?.agendaItems.map((item) => [item.number, item.attachments.map((a) => a.title)])).toEqual([
      ["1.", ["Minutes - January 19, 2021"]],
      ["1.", []],
      ["8.", ["Staff Report", "Tract Map 19008"]],
      ["12.", ["Staff Report", "boards and commissions", "Staff Report", "Tract Map 19008"]],
    ]);
    expect(meeting?.unplacedDocuments).toEqual(["Attachment 3 - Map.pdf"]);
    expect(client._calls.agendasRead).toEqual([AGENDA_URL]);
    expect([...client._calls.attachmentsByMatterId]).toEqual([
      [4931, 1],
      [5122, 1],
      [5120, 1],
      [5227, 1],
    ]);
  });
});
