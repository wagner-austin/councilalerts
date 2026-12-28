import { describe, expect, it } from "vitest";

import { parseQuestysAgenda, questysDocumentsPages } from "../../../src/clients/questys/agenda.js";
import { parseQuestysDocuments } from "../../../src/clients/questys/documents.js";

const AGENDA_URL = "https://local.anaheim.net/docs_agend/questys_pub/1/Agenda.html";

function page(...paragraphs: readonly string[]): string {
  return `<html><body>${paragraphs.join("")}</body></html>`;
}

describe("Questys agenda edge shapes", () => {
  it("keeps an unnumbered item, and a heading with no colon names its whole text", () => {
    expect(
      parseQuestysAgenda(
        page(
          "<p><b>STUDY SESSION</b></p>",
          `<p><a name="AI7_NAME"></a><a href="2/3/7/Documents.htm">Receive a report</a></p>`,
        ),
        AGENDA_URL,
      ),
    ).toEqual([
      {
        number: "",
        title: "Receive a report",
        section: "STUDY SESSION",
        documentsUrl: "https://local.anaheim.net/docs_agend/questys_pub/1/2/3/7/Documents.htm",
      },
    ]);
  });

  it("skips a bookmark with no documents page, a documents link with no item id, and empty bold text", () => {
    expect(
      parseQuestysAgenda(
        page(
          `<p><a name="AI9_NAME"></a><b>CITY OF ANAHEIM AGENDA</b></p>`,
          "<p><b> </b></p>",
          `<p><a name="Other_NAME"></a><a href="notes/Documents.htm">stray</a></p>`,
          `<p><a name="AI8_NAME"></a>1. <a href="2/3/8/Documents.htm">Approve minutes</a></p>`,
        ),
        AGENDA_URL,
      ).map((item) => [item.number, item.title, item.section]),
    ).toEqual([["1", "Approve minutes", "CITY OF ANAHEIM AGENDA"]]);
  });

  it("leaves out an item with only an unnumbered _RBKM when no numbered paragraph above it is free", () => {

    const publication = page(
      `<p><a name="AI4_RBKM"></a><a href="2/3/4/Documents.htm">RESOLUTION NO. approving a plan</a></p>`,
      `<p><a name="AI5_NAME"></a>1. <a href="2/3/5/Documents.htm">Approve minutes</a></p>`,
      `<p><a href="2/3/5/Documents.htm">Public hearing closed.</a> <a href="notes/Documents.htm">stray</a></p>`,
      `<p><a name="AI6_RBKM"></a><a href="2/3/6/Documents.htm">RESOLUTION NO. approving a map</a></p>`,
    );
    expect(parseQuestysAgenda(publication, AGENDA_URL).map((item) => [item.number, item.title])).toEqual([["1", "Approve minutes"]]);

    expect(questysDocumentsPages(publication, AGENDA_URL)).toEqual([
      "https://local.anaheim.net/docs_agend/questys_pub/1/2/3/4/Documents.htm",
      "https://local.anaheim.net/docs_agend/questys_pub/1/2/3/5/Documents.htm",
      "https://local.anaheim.net/docs_agend/questys_pub/1/2/3/6/Documents.htm",
    ]);
  });

  it("caps a title and a heading at 500 characters", () => {
    const long = "X".repeat(505);
    const [item] = parseQuestysAgenda(
      page(`<p><b>${long}</b></p>`, `<p><a name="AI5_NAME"></a><a href="2/3/5/Documents.htm">${long}</a></p>`),
      AGENDA_URL,
    );
    expect([item?.title.length, item?.section?.length]).toEqual([500, 500]);
  });

  it("reads only the file-shaped links of a documents page, not a link of any other shape", () => {
    const documentsUrl = "https://local.anaheim.net/docs_agend/questys_pub/1/2/3/7/Documents.htm";
    expect(
      parseQuestysDocuments(
        page(`<p><a href="../../../Agenda.html">Back to agenda</a></p>`, `<p><a href="50746/50746.3.pdf">Staff Report</a></p>`),
        documentsUrl,
      ).map((attachment) => [attachment.title, attachment.url]),
    ).toEqual([["Staff Report", "https://local.anaheim.net/docs_agend/questys_pub/1/2/3/7/50746/50746.3.pdf"]]);
  });
});
