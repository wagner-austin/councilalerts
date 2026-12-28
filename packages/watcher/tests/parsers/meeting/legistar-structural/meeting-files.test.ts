import { describe, expect, it } from "vitest";
import type {
  LegistarEventItem,
  LegistarInSitePage,
  LegistarMatterAttachment,
} from "../../../../src/clients/legistar/types.js";

import {
  _setClientFactoryForTesting,
  parseLegistarStructural,
} from "../../../../src/parsers/meeting/legistar-structural/orchestrator.js";
import {
  projectMeetingFileItems,
  unplacedItemFiles,
} from "../../../../src/parsers/meeting/legistar-structural/meeting-files.js";
import { buildParserContext } from "../../../_test-hooks.js";
import {
  SOURCE_CONFIG,
  attachment,
  event,
  eventItem,
  installLegistarFixture,
  makeFakeClient,
} from "./_harness.js";

installLegistarFixture();

const PRESENTATIONS = "https://costamesa.legistar.com/View.ashx?M=E2&ID=1189331&GUID=E7FFFB60-CAB4-4FCE-BEFB-238D29C556A0";
const PUBLIC_COMMENTS = "https://costamesa.legistar.com/View.ashx?M=E3&ID=1189331&GUID=E7FFFB60-CAB4-4FCE-BEFB-238D29C556A0";

const COSTA_MESA_1205: LegistarInSitePage = Object.freeze({
  meetingFiles: [
    { label: "Presentations", url: PRESENTATIONS },
    { label: "Public Comments", url: PUBLIC_COMMENTS },
  ],
  itemFileNumbers: ["24-192", "24-214"],
});

describe("projectMeetingFileItems", () => {
  it("places each of the meeting's own files on an item numbered and titled with its label", () => {
    const items = projectMeetingFileItems(COSTA_MESA_1205);
    expect(items.map((i) => [i.number, i.title, i.section, i.action, i.description])).toEqual([
      ["Presentations", "Presentations", null, null, null],
      ["Public Comments", "Public Comments", null, null, null],
    ]);
    expect(items[0]?.attachments).toEqual([
      {
        url: PRESENTATIONS,
        title: "Presentations",
        attachmentType: "presentation",
        content: null,
        vaultDocId: null,
        pages: null,
        downloadAccess: { kind: "open" },
      },
    ]);
  });

  it("holds the files that share a label on one item, in page order", () => {
    const items = projectMeetingFileItems({
      meetingFiles: [
        { label: "Supplemental Material", url: "https://x/e1" },
        { label: "Public Comments", url: "https://x/e2" },
        { label: "Supplemental Material", url: "https://x/e3" },
      ],
      itemFileNumbers: [],
    });
    expect(items.map((i) => [i.number, i.attachments.map((a) => a.url)])).toEqual([
      ["Supplemental Material", ["https://x/e1", "https://x/e3"]],
      ["Public Comments", ["https://x/e2"]],
    ]);
  });

  it("places nothing when the page was not read", () => {
    expect(projectMeetingFileItems(null)).toEqual([]);
  });
});

describe("unplacedItemFiles", () => {
  const items: readonly LegistarEventItem[] = [
    eventItem(1, { matterId: 2784, matterFile: "24-192" }),
    eventItem(2, { agendaNumber: null, title: "CALL TO ORDER" }),
  ];

  it("names each grid matter no API item carries", () => {
    expect(unplacedItemFiles(COSTA_MESA_1205, items)).toEqual(["File 24-214"]);
  });

  it("reads a grid whose every matter an item carries as fully placed", () => {
    expect(unplacedItemFiles({ meetingFiles: [], itemFileNumbers: ["24-192"] }, items)).toEqual([]);
  });

  it("measures nothing when the page was not read", () => {
    expect(unplacedItemFiles(null, items)).toBeNull();
  });
});

describe("parseLegistarStructural, with the InSite page", () => {
  it("appends the meeting's own files after its items and records the grid's matters no item carries", async () => {
    const client = makeFakeClient({
      events: [event(1205, "2024-05-21")],
      matters: [],
      attachmentsByMatterId: new Map<number, readonly LegistarMatterAttachment[]>([
        [2784, [attachment(31, "Staff Report", "https://x/warrant-sr.pdf")]],
      ]),
      itemsByEventId: new Map([[1205, [eventItem(70001, { agendaNumber: "3.", matterId: 2784, matterFile: "24-192" })]]]),
      inSitePageByEventId: new Map([[1205, COSTA_MESA_1205]]),
    });
    _setClientFactoryForTesting(() => client);
    const [meeting] = await parseLegistarStructural(
      { ...SOURCE_CONFIG, legistarClient: "costamesa", jurisdiction: "costa-mesa", bodySlug: "council" },
      buildParserContext(),
    );
    expect(meeting?.agendaItems.map((i) => [i.number, i.attachments.map((a) => a.url)])).toEqual([
      ["3.", ["https://x/warrant-sr.pdf"]],
      ["Presentations", [PRESENTATIONS]],
      ["Public Comments", [PUBLIC_COMMENTS]],
    ]);
    expect(meeting?.unplacedDocuments).toEqual(["File 24-214"]);
  });

  it("reads a page InSite removed, which lists nothing, as every document placed", async () => {
    const client = makeFakeClient({ events: [event(4327, "2025-09-08")], matters: [], attachmentsByMatterId: new Map() });
    _setClientFactoryForTesting(() => client);
    const [meeting] = await parseLegistarStructural(SOURCE_CONFIG, buildParserContext());
    expect(meeting?.unplacedDocuments).toEqual([]);
    expect(meeting?.agendaItems).toEqual([]);
  });
});
