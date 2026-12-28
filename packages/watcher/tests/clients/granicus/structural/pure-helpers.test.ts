import {
  describe,
  expect,
  it,
} from "vitest";
import { MEETING_NAME_MAX_LENGTH } from "../../../../src/clients/granicus/constants.js";
import { TITLE_MAX_LENGTH } from "../../../../src/clients/printed-text.js";
import {
  extractRegexGroup,
  parseDate,
  parsePostedDate,
  truncateMeetingName,
} from "../../../../src/clients/granicus/pure-helpers.js";
import { cleanText, loadHtml } from "../../../../src/clients/html-dom.js";
import {
  extractActionFromCell,
  extractMeetingName,
  extractTitleFromCell,
} from "../../../../src/clients/granicus/dom-helpers.js";
import { requireMatchGroup } from "@councilalerts/shared";
import type {
  Element,
} from "domhandler";

describe("requireMatchGroup", () => {
  it("returns the captured group when present", () => {
    const match = /^(\w+)\s+(\w+)$/.exec("hello world");
    if (match === null) throw new Error("regex setup error");
    expect(requireMatchGroup(match, 1)).toBe("hello");
    expect(requireMatchGroup(match, 2)).toBe("world");
  });

  it("throws when the group index is absent", () => {
    const match = /^(\w+)$/.exec("hello");
    if (match === null) throw new Error("regex setup error");
    expect(() => requireMatchGroup(match, 2)).toThrow(
      /regex match group 2 missing/,
    );
  });
});

describe("parseDate", () => {
  it("parses full month name", () => {
    expect(parseDate("January 14, 2026")).toBe("2026-01-14");
  });

  it("parses abbreviated month", () => {
    expect(parseDate("Jan 7, 2026")).toBe("2026-01-07");
  });

  it("parses date without comma", () => {
    expect(parseDate("March 5 2026")).toBe("2026-03-05");
  });

  it("returns null when no date is found", () => {
    expect(parseDate("No date here")).toBe(null);
  });

  it("handles non-breaking space", () => {
    expect(parseDate("January 14, 2026")).toBe("2026-01-14");
  });

  it("zero-pads single-digit day", () => {
    expect(parseDate("February 3, 2026")).toBe("2026-02-03");
  });

  it("parses May (full-name-only month)", () => {
    expect(parseDate("May 15, 2026")).toBe("2026-05-15");
  });
});

describe("parsePostedDate", () => {
  it.each([

    ["Date, Dec 19, 2022 - 01:47 PM", "2022-12-19"],
    ["Date, Apr 10, 2024 - 02:47 PM", "2024-04-10"],

    ["12/16/21", "2021-12-16"],
    ["01/18/22", "2022-01-18"],
    ["3/5/2024", "2024-03-05"],
    ["", null],
    ["Agenda", null],
    ["12/16", null],
  ])("reads %j as %j", (text, expected) => {
    expect(parsePostedDate(text)).toBe(expected);
  });
});

describe("extractRegexGroup", () => {
  it("extracts the first capture group", () => {
    const pattern = /event_id=(\w+)/;
    expect(extractRegexGroup(pattern, "url?event_id=abc123")).toBe("abc123");
  });

  it("returns null when no match", () => {
    const pattern = /event_id=(\w+)/;
    expect(extractRegexGroup(pattern, "no match")).toBe(null);
  });

  it("throws when the regex matches but has no capture group", () => {

    const pattern = /no-group/;
    expect(() => extractRegexGroup(pattern, "no-group here")).toThrow(
      "regex match group 1 missing",
    );
  });
});

describe("extractMeetingName", () => {

  const COMMISSION_ROW_HTML =
    '<table><tr class="odd">' +
    '<td class="listItem" headers="Name FINANCE-COMMISSION-REGULAR-MEETING" ' +
    'id="FINANCE-COMMISSION-REGULAR-MEETING" scope="row">' +
    "FINANCE COMMISSION REGULAR MEETING" +
    "</td>" +
    '<td class="listItem" headers="Date FINANCE-COMMISSION-REGULAR-MEETING">' +
    "May 4, 2026</td>" +
    '<td class="listItem"><a href="//irvine.granicus.com/AgendaViewer.php?' +
    'view_id=85&amp;clip_id=7334" target="_blank">Agenda</a></td>' +
    '<td class="listItem"><a href="javascript:void(0);" ' +
    'onclick="window.open(\'//player\',\'p\')">Audio Open</a></td>' +
    '<td class="listItem"><a href="javascript:void(0);" ' +
    'onclick="window.open(\'//wmp\',\'w\')">Audio Only in Windows Media ' +
    "Player</a></td>" +
    "</tr></table>";

  const COUNCIL_ROW_HTML =
    '<table><tr class="listingRow">' +
    '<td class="listItem" headers="Name" scope="row">' +
    "CITY COUNCIL REGULAR MEETING - CANCELED" +
    "</td>" +
    '<td class="listItem" headers="Date">May 26, 2026 - 04:00 PM</td>' +
    '<td class="listItem" headers="AgendaLink">' +
    '<a href="//irvine.granicus.com/AgendaViewer.php?view_id=68&amp;' +
    'event_id=2844" target="_blank">Agenda</a></td>' +
    '<td class="listItem">' +
    '<a href="#" class="ecomment">eComment</a></td>' +
    "</tr></table>";

  it("extracts the name from a commission-layout row", () => {
    const $ = loadHtml(COMMISSION_ROW_HTML);
    const row = $("tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing from commission HTML");
    }
    expect(extractMeetingName($, row)).toBe(
      "FINANCE COMMISSION REGULAR MEETING",
    );
  });

  it("extracts the name from a council-layout row, preserving the - CANCELED suffix", () => {
    const $ = loadHtml(COUNCIL_ROW_HTML);
    const row = $("tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing from council HTML");
    }
    expect(extractMeetingName($, row)).toBe(
      "CITY COUNCIL REGULAR MEETING - CANCELED",
    );
  });

  it.each([

    [
      '<td class="listItem" tabindex="0" headers="Name" id="City-Council-on-2026-11-10-4:30-PM" scope="row">' +
        '\n                <span class="visuallyHidden">Name, </span>\n                                City Council on 2026-11-10 4:30 PM\n              </td>',
      "City Council on 2026-11-10 4:30 PM",
    ],
    [
      '<td class="listItem" tabindex="0" headers="Name"><span class="visuallyHidden">Meeting, </span>City Council</td>',
      "City Council",
    ],
  ])("leaves out the hidden label a name cell opens with: %s", (cell, name) => {
    const $ = loadHtml(`<table><tr>${cell}<td headers="Date">Nov 10, 2026</td></tr></table>`);
    const row = $("tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing from the labelled row");
    }
    expect(extractMeetingName($, row)).toBe(name);
  });

  it("ignores UI labels in sibling cells (Audio Open / Windows Media Player / eComment)", () => {

    const $commission = loadHtml(COMMISSION_ROW_HTML);
    const commissionRow = $commission("tr").get(0);
    if (commissionRow === undefined) {
      throw new Error("fixture sanity: <tr> missing from commission HTML");
    }
    const commissionName = extractMeetingName($commission, commissionRow);
    expect(commissionName.includes("Audio Open")).toBe(false);
    expect(commissionName.includes("Windows Media Player")).toBe(false);
    expect(commissionName.includes("Agenda")).toBe(false);

    const $council = loadHtml(COUNCIL_ROW_HTML);
    const councilRow = $council("tr").get(0);
    if (councilRow === undefined) {
      throw new Error("fixture sanity: <tr> missing from council HTML");
    }
    const councilName = extractMeetingName($council, councilRow);
    expect(councilName.includes("eComment")).toBe(false);
    expect(councilName.includes("Agenda")).toBe(false);
  });

  it("collapses whitespace within the name cell (mirrors cleanText)", () => {
    const html =
      '<table><tr><td headers="Name">  Padded   Name\n  Continues  </td></tr></table>';
    const $ = loadHtml(html);
    const row = $("tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing");
    }
    expect(extractMeetingName($, row)).toBe("Padded Name Continues");
  });

  it("returns the empty string when row is null", () => {
    const $ = loadHtml("<html></html>");
    expect(extractMeetingName($, null)).toBe("");
  });

  it("reads the cell under a <th>Name</th> heading when no cell is tagged, ignoring a nested table's headings", () => {
    const html =
      "<table><thead><tr><th>Date</th><th>Name</th></tr></thead><tbody><tr>" +
      '<td class="listItem">May 4, 2026</td><td class="listItem">City Council</td>' +
      "<td><table><thead><tr><th>Name</th></tr></thead></table></td>" +
      "</tr></tbody></table>";
    const $ = loadHtml(html);
    const row = $("tbody > tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing");
    }
    expect(extractMeetingName($, row)).toBe("City Council");
  });

  it("returns the empty string when the row has no name cell", () => {
    const html =
      '<table><tr><td class="listItem">no headers attribute</td>' +
      '<td class="listItem">no Name token either</td></tr></table>';
    const $ = loadHtml(html);
    const row = $("tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing");
    }
    expect(extractMeetingName($, row)).toBe("");
  });

  it("returns the untruncated full string (truncation is truncateMeetingName's job)", () => {

    const longName = "X".repeat(600);
    const html = `<table><tr><td headers="Name">${longName}</td></tr></table>`;
    const $ = loadHtml(html);
    const row = $("tr").get(0);
    if (row === undefined) {
      throw new Error("fixture sanity: <tr> missing");
    }
    expect(extractMeetingName($, row)).toBe(longName);
  });
});

describe("truncateMeetingName", () => {
  it("returns short names unchanged", () => {
    expect(truncateMeetingName("Council Meeting")).toBe("Council Meeting");
  });

  it("returns exactly the cap when the input equals the cap", () => {
    const exact = "Y".repeat(MEETING_NAME_MAX_LENGTH);
    expect(truncateMeetingName(exact)).toBe(exact);
  });

  it("truncates names over the cap", () => {
    const long = "Z".repeat(MEETING_NAME_MAX_LENGTH + 50);
    const result = truncateMeetingName(long);
    expect(result.length).toBe(MEETING_NAME_MAX_LENGTH);
    expect(result).toBe("Z".repeat(MEETING_NAME_MAX_LENGTH));
  });
});

describe("cleanText", () => {
  it("collapses whitespace and trims", () => {
    const $ = loadHtml("<p>  hello   world\n  </p>");
    expect(cleanText($("p"))).toBe("hello world");
  });

  it("returns empty string for empty selection", () => {
    const $ = loadHtml("<p></p>");
    expect(cleanText($("p"))).toBe("");
  });
});

describe("extractActionFromCell", () => {
  function loadCell(html: string): { $: ReturnType<typeof loadHtml>; cell: Element } {
    const $ = loadHtml(html);
    const cellEl = $("td").get(0);
    if (cellEl === undefined) {
      throw new Error("test fixture missing <td>");
    }
    return { $, cell: cellEl };
  }

  it("extracts Approve", () => {
    const { $, cell } = loadCell(
      "<td>TITLE<br/><strong>ACTION:</strong> <p>Approve the budget.<p></td>",
    );
    expect(extractActionFromCell($, cell)).toBe("Approve");
  });

  it("returns null when there is no ACTION label", () => {
    const { $, cell } = loadCell("<td>TITLE</td>");
    expect(extractActionFromCell($, cell)).toBe(null);
  });

  it("strips a leading dash after ACTION:", () => {
    const { $, cell } = loadCell(
      "<td>T<strong>ACTION:</strong> - Adopt the resolution.<p></td>",
    );
    expect(extractActionFromCell($, cell)).toBe("Adopt");
  });

  it("strips a leading '1)' numbering prefix", () => {
    const { $, cell } = loadCell(
      "<td>T<strong>ACTION:</strong> <p>1) Receive and file the report.<p></td>",
    );
    expect(extractActionFromCell($, cell)).toBe("Receive and file");
  });

  it("returns null when the verb is not on the recognised list", () => {
    const { $, cell } = loadCell(
      "<td>T<strong>ACTION:</strong> <p>None required.<p></td>",
    );
    expect(extractActionFromCell($, cell)).toBe(null);
  });
});

describe("extractTitleFromCell", () => {
  function loadCell(html: string): { $: ReturnType<typeof loadHtml>; cell: Element } {
    const $ = loadHtml(html);
    const cellEl = $("td").get(0);
    if (cellEl === undefined) {
      throw new Error("test fixture missing <td>");
    }
    return { $, cell: cellEl };
  }

  it("extracts a title without an ACTION clause", () => {
    const { $, cell } = loadCell("<td>FISCAL YEAR BUDGET UPDATE</td>");
    expect(extractTitleFromCell($, cell)).toBe("FISCAL YEAR BUDGET UPDATE");
  });

  it("strips an ACTION section from the title", () => {
    const { $, cell } = loadCell(
      "<td>MINUTES<br/><strong>ACTION:</strong> Approve.<p></td>",
    );
    expect(extractTitleFromCell($, cell)).toBe("MINUTES");
  });

  it("truncates titles over TITLE_MAX_LENGTH chars", () => {
    const { $, cell } = loadCell("<td>" + "X".repeat(600) + "</td>");
    expect(extractTitleFromCell($, cell).length).toBe(TITLE_MAX_LENGTH);
  });
});

