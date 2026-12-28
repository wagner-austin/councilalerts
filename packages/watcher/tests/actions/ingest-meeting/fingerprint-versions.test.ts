import {
  describe,
  expect,
  it,
} from "vitest";
import {
  AttachmentKind,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  finalizeParsedMeeting,
} from "@councilalerts/civic-sources";
import { MeetingPlatform, PlatformKeyType, meetingParseRevision, sha256HexOfStrings } from "@councilalerts/shared";
import type { ParsedAttachment, ParsedMeeting } from "@councilalerts/civic-sources";
import {
  fingerprintMeeting,
  fingerprintParsedMeeting,
  minutesDigestOf,
} from "../../../src/actions/ingest-meeting/index.js";

const AGENDA_URL: string =
  "https://ocfastorage.azurewebsites.net/Uploads/BoardAgendaAndMinutes/2026/Board/bd260924.pdf";

function attachment(url: string): ParsedAttachment {
  return Object.freeze({
    url,
    title: url.slice(url.lastIndexOf("/") + 1),
    attachmentType: AttachmentKind.Document,
    content: null,
    vaultDocId: null,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

function meetingWith(attachments: readonly ParsedAttachment[]): ParsedMeeting {
  return finalizeParsedMeeting({
    jurisdiction: "ocfa",
    bodySlug: "board",
    platform: MeetingPlatform.OcfaAzureBlob,
    date: "2026-09-24",
    startTime: null,
    location: null,
    meetingType: MeetingType.Regular,
    name: "Board of Directors",
    agendaUrl: AGENDA_URL,
    agendaExtractUrl: AGENDA_URL,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: Object.freeze([]),
    agendaItems: Object.freeze([
      Object.freeze({
        number: "1",
        title: "Meeting Documents",
        section: null,
        action: null,
        description: null,
        attachments: Object.freeze([...attachments]),
      }),
    ]),
    minutesText: null,
    unplacedDocuments: null,
    documentAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

function fingerprintOf(meeting: ParsedMeeting): string {
  return fingerprintMeeting(
    null,
    meeting.jurisdiction,
    meeting.bodySlug,
    meeting.date,
    meeting.name,
    meeting.contentDigest,
    meeting.minutesUrl,
    meeting.videoUrl,
    minutesDigestOf(meeting),
    meetingParseRevision(meeting.platformKeys),
    meeting.startTime,
    meeting.location,
    meeting.scheduled,
    meeting.scheduledLinks,
  );
}

describe("fingerprintMeeting optional suffix components", () => {
  it("matches the exact canonical fingerprint with no version suffix", () => {
    const meeting = meetingWith([attachment(AGENDA_URL)]);
    expect(fingerprintOf(meeting)).toBe(
      `ocfa|board|2026-09-24|Board of Directors|${meeting.contentDigest}||`,
    );
    expect(fingerprintParsedMeeting(meeting)).toBe(
      `ocfa|board|2026-09-24|Board of Directors|${meeting.contentDigest}||`,
    );
    expect(
      fingerprintMeeting(
        "evt-1",
        "ocfa",
        "board",
        "2026-09-24",
        "Board of Directors",
        meeting.contentDigest,
        "https://example.test/m.pdf",
        null,
        "",
        0,
        null,
        null,
        false,
        null,
      ),
    ).toBe(`ocfa|board|evt-1|${meeting.contentDigest}|https://example.test/m.pdf|`);
    expect(
      fingerprintMeeting(
        "evt-1",
        "ocfa",
        "board",
        "2026-09-24",
        "Board of Directors",
        meeting.contentDigest,
        null,
        null,
        "",
        0,
        null,
        null,
        true,
        null,
      ),
    ).toBe(`ocfa|board|evt-1|${meeting.contentDigest}|||s:scheduled`);
    const withAgendaLink = fingerprintMeeting(
      "evt-1",
      "ocfa",
      "board",
      "2026-09-24",
      "Board of Directors",
      meeting.contentDigest,
      null,
      null,
      "",
      0,
      null,
      null,
      true,
      { agendaUrl: "https://example.test/a.pdf", videoUrl: null },
    );
    const withBothLinks = fingerprintMeeting(
      "evt-1",
      "ocfa",
      "board",
      "2026-09-24",
      "Board of Directors",
      meeting.contentDigest,
      null,
      null,
      "",
      0,
      null,
      null,
      true,
      { agendaUrl: "https://example.test/a.pdf", videoUrl: "https://example.test/v" },
    );
    const withVideoOnly = fingerprintMeeting(
      "evt-1",
      "ocfa",
      "board",
      "2026-09-24",
      "Board of Directors",
      meeting.contentDigest,
      null,
      null,
      "",
      0,
      null,
      null,
      true,
      { agendaUrl: null, videoUrl: "https://example.test/v" },
    );
    expect(withAgendaLink).toContain("|s:scheduled|sl:");
    expect(withBothLinks).not.toBe(withAgendaLink);
    expect(withVideoOnly).not.toBe(withBothLinks);
  });

  it("appends |r:<n> only for a meeting read at a raised parse revision, so raising it re-dispatches a meeting whose content did not move", () => {
    const keyed = (keyType: PlatformKeyType): ParsedMeeting =>
      finalizeParsedMeeting({
        ...meetingWith([attachment(AGENDA_URL)]),
        platformKeys: Object.freeze([{ keyType, keyValue: "1064" }]),
      });
    const unraised = keyed(PlatformKeyType.YoutubeVideoId);
    const raised = keyed(PlatformKeyType.CivicClerkEventId);
    expect(raised.contentDigest).toBe(unraised.contentDigest);
    expect(fingerprintOf(unraised)).toBe(`ocfa|board|2026-09-24|Board of Directors|${unraised.contentDigest}||`);

    expect(fingerprintOf(raised)).toBe(`${fingerprintOf(unraised)}|r:${String(meetingParseRevision(raised.platformKeys))}`);
  });

  it("appends |m:<digest> only when the parser embedded minutes, so minutes that arrive later are a new fingerprint", () => {
    const before = meetingWith([attachment(AGENDA_URL)]);
    const after = finalizeParsedMeeting({ ...before, minutesText: "Called to order 7:05 PM.\n\n1. CONSENT CALENDAR" });
    const blank = finalizeParsedMeeting({ ...before, minutesText: "" });
    expect([minutesDigestOf(before), minutesDigestOf(blank)]).toEqual(["", ""]);
    expect(minutesDigestOf(after)).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprintOf(after)).toBe(`${fingerprintOf(before)}|m:${minutesDigestOf(after)}`);
    expect(fingerprintOf(blank)).toBe(fingerprintOf(before));
  });

  it("appends |t:<HH:MM> and |l:<sha256> only when startTime/location are non-null, so changes re-dispatch without churning null rows", () => {
    const bare = meetingWith([attachment(AGENDA_URL)]);
    const withTime = finalizeParsedMeeting({ ...bare, startTime: "17:30" });
    const movedTime = finalizeParsedMeeting({ ...bare, startTime: "18:00" });
    const withLocation = finalizeParsedMeeting({ ...bare, location: "Council Chambers" });
    const movedLocation = finalizeParsedMeeting({ ...bare, location: "Community Center" });
    const withBoth = finalizeParsedMeeting({
      ...bare,
      startTime: "18:30",
      location: "City Council Chambers, 100 Civic Center Drive",
    });

    expect(bare.contentDigest).toBe(withBoth.contentDigest);
    expect(fingerprintOf(withTime)).toBe(`${fingerprintOf(bare)}|t:17:30`);
    expect(fingerprintOf(movedTime)).toBe(`${fingerprintOf(bare)}|t:18:00`);
    expect(fingerprintOf(movedTime)).not.toBe(fingerprintOf(withTime));

    const expectedLocHash = sha256HexOfStrings(["Council Chambers"]);
    expect(expectedLocHash).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprintOf(withLocation)).toBe(`${fingerprintOf(bare)}|l:${expectedLocHash}`);
    expect(fingerprintOf(movedLocation)).not.toBe(fingerprintOf(withLocation));

    const expectedBothLocHash = sha256HexOfStrings(["City Council Chambers, 100 Civic Center Drive"]);
    expect(fingerprintOf(withBoth)).toBe(`${fingerprintOf(bare)}|t:18:30|l:${expectedBothLocHash}`);
    expect(fingerprintParsedMeeting(withBoth)).toBe(fingerprintOf(withBoth));
  });
});
