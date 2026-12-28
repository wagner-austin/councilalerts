import { describe, expect, it } from "vitest";

import { OPEN_DOWNLOAD_ACCESS, AttachmentKind } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { attachNumberedDocuments } from "../../../src/parsers/agenda-pdf/printed-numbered.js";

function item(number: string, title: string, ...documents: readonly string[]): ParsedAgendaItem {
  return {
    number,
    title,
    section: null,
    action: null,
    description: null,
    attachments: documents.map((name) => ({
      url: `https://ecms.example/${encodeURIComponent(name)}`,
      title: name,
      attachmentType: AttachmentKind.Document,
      content: null,
      vaultDocId: null,
      pages: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    })),
  };
}

const PRINTED: readonly ParsedAgendaItem[] = [
  item("I.", "ROLL CALL - 4:00 p.m."),
  item("SS1.", "Clarification of Items on the Consent Calendar"),
  item("SS2.", "Recognition of the Freeway Fighters"),
  item("1.", "Ordinance No. 2022-7: City Council Redistricting Map (PA2021-035)"),
  item("2.", "Minutes for the February 22, 2022 City Council Meeting"),
  item("3.", "Reading of Ordinances"),
];

describe("attachNumberedDocuments", () => {
  it("gives each printed item the documents numbered for it, and leaves the rest as printed", () => {
    const joined = attachNumberedDocuments(PRINTED, [
      item("01", "City Council Redistricting Map (PA2021-035)", "01 - City Council Redistricting Map (PA2021-035)", "01 - City Council Redistricting Map (PA2021-035) - PowerPoint"),
      item("02", "Minutes", "02 - Minutes", "02 - Minutes - Amended"),
      item("SS2", "Freeway Fighters - PowerPoint", "SS2 - Freeway Fighters - PowerPoint", "SS2 - Freeway Fighters - Proclamation/Photo"),
    ]);
    expect(joined.map((entry) => [entry.number, entry.title.slice(0, 30), entry.attachments.map((a) => a.title)])).toEqual([
      ["I.", "ROLL CALL - 4:00 p.m.", []],
      ["SS1.", "Clarification of Items on the ", []],
      ["SS2.", "Recognition of the Freeway Fig", ["SS2 - Freeway Fighters - PowerPoint", "SS2 - Freeway Fighters - Proclamation/Photo"]],
      ["1.", "Ordinance No. 2022-7: City Cou", ["01 - City Council Redistricting Map (PA2021-035)", "01 - City Council Redistricting Map (PA2021-035) - PowerPoint"]],
      ["2.", "Minutes for the February 22, 2", ["02 - Minutes", "02 - Minutes - Amended"]],
      ["3.", "Reading of Ordinances", []],
    ]);
  });

  it("keeps the numbered groups when the print numbers one of them for no item or for two", () => {
    const groups = [item("02", "Minutes", "02 - Minutes"), item("12", "Not printed", "12 - Not printed")];
    expect(attachNumberedDocuments(PRINTED, groups)).toBe(groups);
    const twice = [...PRINTED, item("1.", "CONFERENCE WITH LEGAL COUNSEL")];
    const one = [item("01", "City Council Redistricting Map (PA2021-035)", "01 - City Council Redistricting Map (PA2021-035)")];
    expect(attachNumberedDocuments(twice, one)).toBe(one);
    expect(attachNumberedDocuments([], one)).toBe(one);
  });
});
