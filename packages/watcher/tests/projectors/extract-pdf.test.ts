import {
  describe,
  expect,
  it,
} from "vitest";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import {
  projectAgendaItems,
  projectAttachmentItems,
  projectMinutesItems,
} from "../../src/projectors/index.js";
import {
  MEETING_WITHOUT_EVENT_ID,
  MEETING_WITH_EVENT_ID,
} from "./_harness.js";

describe("projectAttachmentItems", () => {
  it("emits one ParsedItem per nested attachment, with meeting + agenda-item metadata", () => {
    const items = projectAttachmentItems([MEETING_WITH_EVENT_ID]);
    expect(items).toHaveLength(3);
    const [a, b, c] = items;
    if (a === undefined || b === undefined || c === undefined) {
      throw new Error("expected 3 items from the fixture");
    }
    expect(a.key).toBe(
      "https://irvine.granicus.com/MetaViewer.php?event_id=2825&meta_id=1",
    );
    expect(a.url).toBe(a.key);
    expect(a.title).toBe("Staff Report");
    expect(a.publishedAt).toBe("2026-05-12");
    expect(a.metadata).toMatchObject({
      jurisdiction: "irvine",
      bodySlug: "council",
      meetingDate: "2026-05-12",
      meetingName: "City Council Regular Meeting",
      eventId: "2825",
      agendaItemNumber: "1.1",
      attachmentType: "staff_report",
    });
    expect(b.metadata).toMatchObject({
      agendaItemNumber: "2.1",
      attachmentType: "resolution",
    });
    expect(c.metadata).toMatchObject({
      agendaItemNumber: "2.1",
      attachmentType: "correspondence",
    });
  });

  it("emits zero items for a meeting with no agenda items", () => {
    expect(projectAttachmentItems([MEETING_WITHOUT_EVENT_ID])).toEqual([]);
  });

  it("omits eventId from metadata when the meeting carries no granicus_event_id PlatformKey", () => {
    const meeting: ParsedMeeting = {
      ...MEETING_WITH_EVENT_ID,
      platformKeys: Object.freeze([]),
    };
    const items = projectAttachmentItems([meeting]);
    expect(items[0]?.metadata["eventId"]).toBeUndefined();
    expect(items[0]?.metadata["bodySlug"]).toBe("council");
    expect(items[0]?.metadata["jurisdiction"]).toBe("irvine");
  });
});

describe("projectMinutesItems", () => {
  it("emits one item per meeting with a minutesUrl", () => {
    const items = projectMinutesItems([
      MEETING_WITH_EVENT_ID,
      MEETING_WITHOUT_EVENT_ID,
    ]);
    expect(items).toHaveLength(1);
    const first = items[0];
    if (first === undefined) throw new Error("expected one minutes item");
    expect(first.key).toBe(
      `${MEETING_WITH_EVENT_ID.minutesUrl ?? ""}|${MEETING_WITH_EVENT_ID.contentDigest}`,
    );
    expect(first.dedupKey).toBe(first.key);
    expect(first.url).toBe(MEETING_WITH_EVENT_ID.minutesUrl);

    expect(first.title).toBe("City Council Regular Meeting");
    expect(first.metadata["meetingDate"]).toBe("2026-05-12");
    expect(first.metadata["meetingName"]).toBe("City Council Regular Meeting");
  });

  it("skips meetings whose minutesUrl is null", () => {
    expect(projectMinutesItems([MEETING_WITHOUT_EVENT_ID])).toEqual([]);
  });
});

describe("projectAgendaItems", () => {
  it("emits one item per meeting with an agendaExtractUrl, keyed by the extract URL (not the reference link)", () => {
    const items = projectAgendaItems([
      MEETING_WITH_EVENT_ID,
      MEETING_WITHOUT_EVENT_ID,
    ]);
    expect(items).toHaveLength(1);
    const first = items[0];
    if (first === undefined) throw new Error("expected one agenda item");
    expect(first.key).toBe(
      `${MEETING_WITH_EVENT_ID.agendaExtractUrl ?? ""}|${MEETING_WITH_EVENT_ID.contentDigest}`,
    );
    expect(first.dedupKey).toBe(first.key);
    expect(first.url).toBe(MEETING_WITH_EVENT_ID.agendaExtractUrl);

    expect(first.title).toBe("City Council Regular Meeting");
    expect(first.metadata["bodySlug"]).toBe("council");
    expect(first.metadata["jurisdiction"]).toBe("irvine");
    expect(first.metadata["meetingName"]).toBe("City Council Regular Meeting");
  });

  it("skips meetings whose agendaExtractUrl is null", () => {
    expect(projectAgendaItems([MEETING_WITHOUT_EVENT_ID])).toEqual([]);
  });

  it("skips HTML-only agendas (agendaUrl populated, agendaExtractUrl null) — the reference link must NOT leak into extract dispatch", () => {

    const htmlOnlyAgenda: ParsedMeeting = {
      ...MEETING_WITH_EVENT_ID,
      agendaExtractUrl: null,
    };
    expect(projectAgendaItems([htmlOnlyAgenda])).toEqual([]);
  });
});
