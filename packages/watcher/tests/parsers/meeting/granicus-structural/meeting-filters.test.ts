import {
  describe,
  expect,
  it,
} from "vitest";
import { AttachmentKind, MeetingType, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import type { MeetingListEntry } from "../../../../src/clients/granicus/meeting-list-walker.js";
import { knownPlatformKeyMember, PlatformKeyType, type StubResponse } from "@councilalerts/shared";
import { parseGranicusStructural } from "../../../../src/parsers/meeting/granicus-structural/index.js";
import { isKnownMember } from "../../../../src/parsers/meeting/granicus-structural/orchestrator.js";
import { ITEM_NO_ACTION_HTML } from "../../../clients/granicus/structural/_harness.js";
import { makeStubBackedContext, okHtml, stub, toPath, installGranicusStubFixture } from "./_harness.js";

installGranicusStubFixture();

describe("parseGranicusStructural on one listed meeting", () => {
  it("emits the meeting with both its keys, its date and its one agenda item", async () => {
    const viewUrl =
      "https://irvine.granicus.com/ViewPublisher.php?view_id=68";
    const agendaUrl =
      "https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=evt-1";
    const paths = new Map<string, StubResponse>();
    paths.set(
      toPath(viewUrl),
      okHtml(
        `<html><body><table>
          <tr>
            <td>January 14, 2026</td>
            <td headers="Name">City Council Regular Meeting</td><td>
              <a href="/AgendaViewer.php?view_id=68&clip_id=100&event_id=evt-1">Agenda</a>
            </td>
          </tr>
        </table></body></html>`,
      ),
    );
    paths.set(toPath(agendaUrl), okHtml(ITEM_NO_ACTION_HTML));
    stub.setResponsesByPath(paths);

    const meetings = await parseGranicusStructural(
      {
        granicusSubdomain: "irvine",
        viewId: 68,
        jurisdiction: "irvine",
        bodySlug: "council",
      },
      makeStubBackedContext(),
    );
    expect(meetings).toHaveLength(1);
    const first = meetings[0];
    if (first === undefined) {
      throw new Error("meetings[0] missing");
    }
    expect(first.bodySlug).toBe("council");
    expect(first.jurisdiction).toBe("irvine");
    expect(first.platform).toBe("granicus");
    expect(first.date).toBe("2026-01-14");
    expect(first.platformKeys).toEqual([
      { keyType: "granicus_event_id", keyValue: "evt-1" },
      { keyType: "granicus_clip_id", keyValue: "100" },
    ]);
    expect(first.agendaItems).toHaveLength(1);
    expect(first.agendaItems[0]?.number).toBe("3.1");
    expect(first.agendaItems[0]?.attachments).toEqual([]);
  });
});

const {
  _extractGranicusIdFromUrl,
  _attachmentBelongsToMeeting,
  filterCrossEventAttachments,
} = await import(
  "../../../../src/parsers/meeting/granicus-structural/cross-event.js",
);

describe("_extractGranicusIdFromUrl", () => {
  it("extracts event_id from a MetaViewer URL", () => {
    expect(
      _extractGranicusIdFromUrl(
        "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2855&meta_id=187399",
        "event_id",
      ),
    ).toBe("2855");
  });

  it("extracts clip_id from an AgendaViewer URL", () => {
    expect(
      _extractGranicusIdFromUrl(
        "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7399",
        "clip_id",
      ),
    ).toBe("7399");
  });

  it("returns null when the param is absent", () => {
    expect(
      _extractGranicusIdFromUrl(
        "https://irvine.granicus.com/MetaViewer.php?view_id=68&clip_id=7399",
        "event_id",
      ),
    ).toBe(null);
  });

  it("returns null when the param is present but empty (Granicus shape ``view_id=&event_id=...``)", () => {

    expect(
      _extractGranicusIdFromUrl(
        "https://irvine.granicus.com/MetaViewer.php?view_id=&event_id=2855",
        "view_id",
      ),
    ).toBe(null);
  });

  it("returns null when the URL has no query string at all", () => {
    expect(
      _extractGranicusIdFromUrl(
        "https://example.com/some-pdf.pdf",
        "event_id",
      ),
    ).toBe(null);
  });
});

describe("_attachmentBelongsToMeeting", () => {
  it("accepts a URL whose event_id matches the meeting's event_id", () => {
    expect(
      _attachmentBelongsToMeeting(
        "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2855&meta_id=187399",
        "2855",
        "7399",
      ),
    ).toBe(true);
  });

  it("accepts a URL whose clip_id matches the meeting's clip_id (event_id absent)", () => {
    expect(
      _attachmentBelongsToMeeting(
        "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7399",
        "2855",
        "7399",
      ),
    ).toBe(true);
  });

  it("rejects a URL whose event_id differs from the meeting's (the 6.23.26 cross-event bug)", () => {
    expect(
      _attachmentBelongsToMeeting(
        "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2856&meta_id=187434",
        "2855",
        "7399",
      ),
    ).toBe(false);
  });

  it("rejects a URL whose clip_id differs from the meeting's", () => {
    expect(
      _attachmentBelongsToMeeting(
        "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7398",
        "2855",
        "7399",
      ),
    ).toBe(false);
  });

  it("accepts a non-Granicus URL (no event_id or clip_id present)", () => {

    expect(
      _attachmentBelongsToMeeting(
        "https://cityofirvine.gov/some-page",
        "2855",
        "7399",
      ),
    ).toBe(true);
  });

  it("rejects a URL whose event_id is set even when meeting's event_id is null (no positive match)", () => {

    expect(
      _attachmentBelongsToMeeting(
        "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2856&meta_id=187434",
        null,
        "7399",
      ),
    ).toBe(false);
  });
});

describe("filterCrossEventAttachments", () => {
  it("drops foreign-event attachments while keeping legitimate ones (the canonical bug shape)", () => {
    const items = [
      {
        number: "1.1",
        title: "Ordinance 26-08",
        section: "CONSENT CALENDAR",
        action: null,
        description: null,
        attachments: [

          {
            url: "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2855&meta_id=187399",
            title: "1.1",
            attachmentType: AttachmentKind.StaffReport,
            content: null,
            vaultDocId: null,
            pages: null,
            downloadAccess: OPEN_DOWNLOAD_ACCESS,
          },

          {
            url: "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2856&meta_id=187434",
            title: "2.1",
            attachmentType: AttachmentKind.StaffReport,
            content: null,
            vaultDocId: null,
            pages: null,
            downloadAccess: OPEN_DOWNLOAD_ACCESS,
          },

          {
            url: "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7398",
            title: "REVISED AGENDA",
            attachmentType: AttachmentKind.Other,
            content: null,
            vaultDocId: null,
            pages: null,
            downloadAccess: OPEN_DOWNLOAD_ACCESS,
          },
        ],
      },
    ] as const;
    const filtered = filterCrossEventAttachments(items, "2855", "7399");
    expect(filtered.length).toBe(1);
    const item = filtered[0];
    if (item === undefined) throw new Error("expected one item");
    expect(item.attachments.length).toBe(1);
    expect(item.attachments[0]?.title).toBe("1.1");
  });

  it("preserves items whose attachments are all dropped (item itself survives)", () => {

    const items = [
      {
        number: "1.1",
        title: "Some item",
        section: null,
        action: null,
        description: null,
        attachments: [
          {
            url: "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=9999&meta_id=1",
            title: "wrong",
            attachmentType: AttachmentKind.StaffReport,
            content: null,
            vaultDocId: null,
            pages: null,
            downloadAccess: OPEN_DOWNLOAD_ACCESS,
          },
        ],
      },
    ] as const;
    const filtered = filterCrossEventAttachments(items, "2855", "7399");
    expect(filtered.length).toBe(1);
    const item = filtered[0];
    if (item === undefined) throw new Error("expected one item");
    expect(item.attachments.length).toBe(0);
    expect(item.number).toBe("1.1");
  });

  it("returns frozen items + attachments so callers cannot mutate the filtered output", () => {
    const items = [
      {
        number: "1.1",
        title: "Item",
        section: null,
        action: null,
        description: null,
        attachments: [
          {
            url: "https://irvine.granicus.com/MetaViewer.php?view_id=68&event_id=2855&meta_id=1",
            title: "ok",
            attachmentType: AttachmentKind.StaffReport,
            content: null,
            vaultDocId: null,
            pages: null,
            downloadAccess: OPEN_DOWNLOAD_ACCESS,
          },
        ],
      },
    ] as const;
    const filtered = filterCrossEventAttachments(items, "2855", null);
    expect(Object.isFrozen(filtered)).toBe(true);
    const item = filtered[0];
    if (item === undefined) throw new Error("expected one item");
    expect(Object.isFrozen(item)).toBe(true);
    expect(Object.isFrozen(item.attachments)).toBe(true);
  });

  it("handles empty input gracefully", () => {
    const filtered = filterCrossEventAttachments([], "2855", "7399");
    expect(filtered.length).toBe(0);
    expect(Object.isFrozen(filtered)).toBe(true);
  });
});

describe("isKnownMember", () => {

  function entry(eventId: string | null, clipId: string | null): MeetingListEntry {
    return Object.freeze({
      date: "2021-01-12",
      startTime: null,
      meetingType: MeetingType.Regular,
      name: "Placentia City Council Meeting",
      agendaUrl: `https://placentia.granicus.com/AgendaViewer.php?view_id=4&clip_id=${clipId ?? "x"}`,
      minutesUrl: null,
      videoUrl: null,
      eventId,
      clipId,
      recordingMinutes: null,
      postedOn: null,
    });
  }

  const members = new Set([
    knownPlatformKeyMember(PlatformKeyType.GranicusEventId, "evt-1"),
    knownPlatformKeyMember(PlatformKeyType.GranicusClipId, "22"),
  ]);

  it("names an entry by its event id, by its clip id, and neither an entry with other ids nor one with none", () => {
    expect(isKnownMember(entry("evt-1", "11"), members)).toBe(true);
    expect(isKnownMember(entry("evt-2", "22"), members)).toBe(true);
    expect(isKnownMember(entry("evt-3", "33"), members)).toBe(false);
    expect(isKnownMember(entry(null, null), members)).toBe(false);
  });
});
