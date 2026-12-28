import {
  describe,
  expect,
  it,
} from "vitest";
import {
  decodeLegistarArray,
  decodeLegistarEventItem,
  decodeLegistarMatter,
  decodeLegistarMatterAttachment,
} from "../../../src/clients/legistar/decode.js";

describe("decodeLegistarEventItem", () => {
  it("decodes an item with null matter fields + null actionName (procedural item)", () => {
    const it = decodeLegistarEventItem({
      EventItemId: 60138,
      EventItemAgendaSequence: 2,
      EventItemMinutesSequence: 3,
      EventItemAgendaNumber: "1.",
      EventItemTitle: "CALL TO ORDER",
      EventItemMatterId: null,
      EventItemMatterFile: null,
      EventItemPassedFlag: null,
      EventItemActionName: null,
    });
    expect(it.eventItemId).toBe(60138);
    expect(it.agendaSequence).toBe(2);
    expect(it.minutesSequence).toBe(3);
    expect(it.title).toBe("CALL TO ORDER");
    expect(it.matterId).toBe(null);
    expect(it.matterFile).toBe(null);
    expect(it.passed).toBe(null);
    expect(it.actionName).toBe(null);
  });

  it("decodes an item with all matter fields populated + passed=true + action='Adopt'", () => {
    const it = decodeLegistarEventItem({
      EventItemId: 60200,
      EventItemAgendaSequence: 15,
      EventItemMinutesSequence: 15,
      EventItemAgendaNumber: "8.",
      EventItemTitle: "EMPLOYEE SERVICE AWARDS",
      EventItemMatterId: 4567,
      EventItemMatterFile: "2025-4256",
      EventItemPassedFlag: true,
      EventItemActionName: "Adopt",
    });
    expect(it.matterId).toBe(4567);
    expect(it.matterFile).toBe("2025-4256");
    expect(it.passed).toBe(true);
    expect(it.actionName).toBe("Adopt");
  });

  it("decodes an item with passed=false", () => {
    const it = decodeLegistarEventItem({
      EventItemId: 60300,
      EventItemAgendaSequence: 20,
      EventItemMinutesSequence: 20,
      EventItemAgendaNumber: "9.",
      EventItemTitle: "REJECTED MOTION",
      EventItemMatterId: 5000,
      EventItemMatterFile: "2025-5000",
      EventItemPassedFlag: false,
      EventItemActionName: "Defeat",
    });
    expect(it.passed).toBe(false);
    expect(it.actionName).toBe("Defeat");
  });

  it("decodes an item where title + agenda fields are null", () => {
    const it = decodeLegistarEventItem({
      EventItemId: 60400,
      EventItemAgendaSequence: null,
      EventItemMinutesSequence: null,
      EventItemAgendaNumber: null,
      EventItemTitle: null,
      EventItemMatterId: null,
      EventItemMatterFile: null,
      EventItemPassedFlag: null,
      EventItemActionName: null,
    });
    expect(it.title).toBe(null);
    expect(it.agendaSequence).toBe(null);
    expect(it.minutesSequence).toBe(null);
    expect(it.agendaNumber).toBe(null);
  });

  it("decodes a row the minutes list and the agenda does not", () => {

    const it = decodeLegistarEventItem({
      EventItemId: 32467,
      EventItemAgendaSequence: null,
      EventItemMinutesSequence: 6,
      EventItemAgendaNumber: "a.",
      EventItemTitle: "PUBLIC EMPLOYEE APPOINTMENT",
      EventItemMatterId: null,
      EventItemMatterFile: null,
      EventItemPassedFlag: null,
      EventItemActionName: null,
    });
    expect(it.agendaSequence).toBe(null);
    expect(it.minutesSequence).toBe(6);
    expect(it.agendaNumber).toBe("a.");
  });

  it("refuses a row without its minutes sequence", () => {
    expect(() =>
      decodeLegistarEventItem({
        EventItemId: 60500,
        EventItemAgendaSequence: 1,
        EventItemAgendaNumber: "1.",
        EventItemTitle: "CALL TO ORDER",
        EventItemMatterId: null,
        EventItemMatterFile: null,
        EventItemPassedFlag: null,
        EventItemActionName: null,
      }),
    ).toThrow(/EventItem\.EventItemMinutesSequence/);
  });
});

describe("decodeLegistarMatter", () => {
  it("decodes an APPROVAL OF MINUTES matter", () => {
    const m = decodeLegistarMatter({
      MatterId: 6773,
      MatterBodyId: 138,
      MatterFile: "2026-4704",
      MatterTitle: "APPROVAL OF MINUTES",
      MatterTypeName: "Consent",
      MatterIntroDate: "2025-12-18T00:00:00",
    });
    expect(m).toEqual({
      matterId: 6773,
      bodyId: 138,
      file: "2026-4704",
      title: "APPROVAL OF MINUTES",
      typeName: "Consent",
      introDate: "2025-12-18T00:00:00",
    });
  });

  it("decodes a matter with null title + typeName", () => {
    const m = decodeLegistarMatter({
      MatterId: 1,
      MatterBodyId: 138,
      MatterFile: "OLD-1",
      MatterTitle: null,
      MatterTypeName: null,
      MatterIntroDate: "2015-01-01T00:00:00",
    });
    expect(m.title).toBe(null);
    expect(m.typeName).toBe(null);
  });

  it("decodes a matter with null MatterIntroDate (live OCSD shape — 2 of 756 board matters, incl. an APPROVAL OF MINUTES row)", () => {
    const m = decodeLegistarMatter({
      MatterId: 2071,
      MatterBodyId: 138,
      MatterFile: "2020-1000",
      MatterTitle: "APPROVAL OF MINUTES",
      MatterTypeName: "Consent",
      MatterIntroDate: null,
    });
    expect(m.introDate).toBe(null);
    expect(m.title).toBe("APPROVAL OF MINUTES");
  });

  it("decodes a matter with null MatterFile", () => {
    const m = decodeLegistarMatter({
      MatterId: 20181,
      MatterBodyId: 138,
      MatterFile: null,
      MatterTitle: "Proclamation Honoring Casey Morgan",
      MatterTypeName: "Informational Report",
      MatterIntroDate: "2025-11-04T00:00:00",
    });
    expect(m.file).toBe(null);
    expect(m.title).toBe("Proclamation Honoring Casey Morgan");
  });

  it("still refuses a MatterFile of the wrong type", () => {
    expect(() =>
      decodeLegistarMatter({
        MatterId: 1,
        MatterBodyId: 138,
        MatterFile: 2026,
        MatterTitle: null,
        MatterTypeName: null,
        MatterIntroDate: null,
      }),
    ).toThrow(/Matter\.MatterFile/);
  });
});

describe("decodeLegistarEventItem (SQL-bit boolean decode for EventItemPassedFlag)", () => {
  it("accepts the SQL-bit shape EventItemPassedFlag=1 → passed=true (production wire format)", () => {
    const it = decodeLegistarEventItem({
      EventItemId: 70000,
      EventItemAgendaSequence: 5,
      EventItemMinutesSequence: 5,
      EventItemAgendaNumber: "3.",
      EventItemTitle: "Motion passed",
      EventItemMatterId: 1234,
      EventItemMatterFile: "2025-1234",
      EventItemPassedFlag: 1,
      EventItemActionName: "Adopt",
    });
    expect(it.passed).toBe(true);
  });

  it("accepts EventItemPassedFlag=0 → passed=false", () => {
    const it = decodeLegistarEventItem({
      EventItemId: 70001,
      EventItemAgendaSequence: 6,
      EventItemMinutesSequence: 6,
      EventItemAgendaNumber: "4.",
      EventItemTitle: "Motion defeated",
      EventItemMatterId: 1235,
      EventItemMatterFile: "2025-1235",
      EventItemPassedFlag: 0,
      EventItemActionName: "Defeat",
    });
    expect(it.passed).toBe(false);
  });

  it("throws on EventItemPassedFlag with an invalid sentinel (e.g. 2)", () => {
    expect(() =>
      decodeLegistarEventItem({
        EventItemId: 70002,
        EventItemAgendaSequence: 7,
        EventItemMinutesSequence: 7,
        EventItemAgendaNumber: "5.",
        EventItemTitle: "Bad sentinel",
        EventItemMatterId: null,
        EventItemMatterFile: null,
        EventItemPassedFlag: 2,
        EventItemActionName: null,
      }),
    ).toThrow(/EventItemPassedFlag must be null, 0, 1, true, or false; got 2/);
  });
});

describe("decodeLegistarEventItem (non-object guard)", () => {
  it("throws on non-object", () => {
    expect(() => decodeLegistarEventItem("not-an-object")).toThrow(/must be an object/);
  });
});

describe("decodeLegistarMatter (non-object guard)", () => {
  it("throws on non-object", () => {
    expect(() => decodeLegistarMatter(null)).toThrow(/must be an object/);
  });
});

describe("decodeLegistarMatterAttachment", () => {
  it("throws on non-object", () => {
    expect(() => decodeLegistarMatterAttachment(undefined)).toThrow(/must be an object/);
  });

  it("decodes a typical minutes attachment", () => {
    const a = decodeLegistarMatterAttachment({
      MatterAttachmentId: 11234,
      MatterAttachmentName: "12-17-2025 Board of Directors Meeting Minutes",
      MatterAttachmentHyperlink:
        "https://ocsd.legistar1.com/ocsd/attachments/736b652c-7154-47e2-ad5d-d12b5d11e2a5.pdf",
      MatterAttachmentIsHyperlink: false,
    });
    expect(a.attachmentId).toBe(11234);
    expect(a.name).toBe("12-17-2025 Board of Directors Meeting Minutes");
    expect(a.hyperlink).toContain("legistar1.com");
    expect(a.isHyperlink).toBe(false);
  });

  it("throws when required field is missing", () => {
    expect(() =>
      decodeLegistarMatterAttachment({
        MatterAttachmentId: 1,
        MatterAttachmentName: "X",

        MatterAttachmentIsHyperlink: false,
      }),
    ).toThrow("MatterAttachmentHyperlink");
  });
});

describe("decodeLegistarArray", () => {
  it("decodes a homogeneous JSON array", () => {
    const body = JSON.stringify([
      { MatterAttachmentId: 1, MatterAttachmentName: "A", MatterAttachmentHyperlink: "https://x/a.pdf", MatterAttachmentIsHyperlink: false },
      { MatterAttachmentId: 2, MatterAttachmentName: "B", MatterAttachmentHyperlink: "https://x/b.pdf", MatterAttachmentIsHyperlink: true },
    ]);
    const out = decodeLegistarArray(body, decodeLegistarMatterAttachment, "MatterAttachment");
    expect(out.length).toBe(2);
    expect(out[0]?.attachmentId).toBe(1);
    expect(out[1]?.isHyperlink).toBe(true);
  });

  it("returns an empty array for []", () => {
    const out = decodeLegistarArray("[]", decodeLegistarMatterAttachment, "MatterAttachment");
    expect(out).toEqual([]);
  });

  it("throws when response is not an array (object)", () => {
    expect(() =>
      decodeLegistarArray("{}", decodeLegistarMatterAttachment, "MatterAttachment"),
    ).toThrow(/must be a JSON array/);
  });

  it("throws when an entry fails its decoder", () => {
    expect(() =>
      decodeLegistarArray(
        JSON.stringify([{ wrong: "shape" }]),
        decodeLegistarMatterAttachment,
        "MatterAttachment",
      ),
    ).toThrow("MatterAttachmentId");
  });
});

