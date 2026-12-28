import {
  describe,
  expect,
  it,
} from "vitest";
import { finalizeParsedMeeting } from "@councilalerts/civic-sources";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import {
  ExtractPdfMeetingSource,
  projectAgendaItems,
  projectAttachmentItems,
  projectMeetingsForExtractPdf,
  projectMinutesItems,
} from "../../src/projectors/index.js";
import {
  MEETING_WITH_EVENT_ID,
  requireDefined,
} from "./_harness.js";

describe("meeting-level document identity is digest-versioned (PM-109)", () => {

  const revised: ParsedMeeting = finalizeParsedMeeting({
    ...MEETING_WITH_EVENT_ID,
    agendaItems: Object.freeze([
      Object.freeze({
        ...requireDefined(MEETING_WITH_EVENT_ID.agendaItems[0], "fixture item 0"),
        title: "THIS ITEM WAS REMOVED FROM THE AGENDA ORIGINALLY PUBLISHED ON JULY 21, 2026",
      }),
      requireDefined(MEETING_WITH_EVENT_ID.agendaItems[1], "fixture item 1"),
    ]),
  });

  it("re-titling an agenda item changes the agenda item's key AND dedupKey, at an unchanged URL", () => {
    const before = requireDefined(
      projectAgendaItems([MEETING_WITH_EVENT_ID])[0],
      "pre-revision agenda item",
    );
    const after = requireDefined(
      projectAgendaItems([revised])[0],
      "post-revision agenda item",
    );

    expect(after.url).toBe(before.url);

    expect(after.key).not.toBe(before.key);
    expect(after.dedupKey).not.toBe(before.dedupKey);
    expect(after.dedupKey).toBe(after.key);
  });

  it("re-projecting an UNCHANGED meeting yields a byte-identical key, so steady-state re-polls still dedup", () => {

    const first = requireDefined(
      projectAgendaItems([MEETING_WITH_EVENT_ID])[0],
      "first projection",
    );
    const second = requireDefined(
      projectAgendaItems([MEETING_WITH_EVENT_ID])[0],
      "second projection",
    );
    expect(second.key).toBe(first.key);
    expect(second.dedupKey).toBe(first.dedupKey);
  });

  it("applies the same versioning to the minutes slice", () => {
    const before = requireDefined(
      projectMinutesItems([MEETING_WITH_EVENT_ID])[0],
      "pre-revision minutes item",
    );
    const after = requireDefined(
      projectMinutesItems([revised])[0],
      "post-revision minutes item",
    );
    expect(after.url).toBe(before.url);
    expect(after.key).not.toBe(before.key);
    expect(after.dedupKey).toBe(after.key);
  });

  it("leaves attachment items keyed on the bare URL; their URLs already carry identity", () => {
    const attachments = projectAttachmentItems([MEETING_WITH_EVENT_ID]);
    for (const item of attachments) {
      expect(item.key).toBe(item.url);
      expect(item.dedupKey).toBeUndefined();
    }
  });

  it("forces every extract_pdf slice to declare an identity policy", () => {

    const SELF_VERSIONING_URL_SOURCES: readonly ExtractPdfMeetingSource[] = [
      ExtractPdfMeetingSource.Attachments,
    ];
    for (const source of Object.values(ExtractPdfMeetingSource)) {
      const items = projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], {
        source,
      });
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        if (SELF_VERSIONING_URL_SOURCES.includes(source)) {

          expect(item.key).toBe(item.url);
          expect(item.dedupKey).toBeUndefined();
        } else {

          expect(item.key).toBe(
            `${item.url}|${MEETING_WITH_EVENT_ID.contentDigest}`,
          );
          expect(item.dedupKey).toBe(item.key);
        }
      }
    }
  });

  it("throws rather than emitting a URL-only identity when contentDigest is empty", () => {

    const digestless: ParsedMeeting = {
      ...MEETING_WITH_EVENT_ID,
      contentDigest: "",
    };
    expect(() => projectAgendaItems([digestless])).toThrow(
      /contentDigest is empty.*freeze at first extraction \(PM-109\)/s,
    );
    expect(() => projectMinutesItems([digestless])).toThrow(
      /contentDigest is empty/,
    );
  });
});
