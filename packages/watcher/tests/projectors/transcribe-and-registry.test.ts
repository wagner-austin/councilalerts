import {
  describe,
  expect,
  it,
} from "vitest";
import { MeetingType, OPEN_DOWNLOAD_ACCESS, finalizeParsedMeeting } from "@councilalerts/civic-sources";
import { MeetingPlatform, PlatformKeyType } from "@councilalerts/shared";
import type { ParsedMeeting, TranscriptionSource } from "@councilalerts/civic-sources";
import {
  getMeetingsToItemsProjector,
  listRegisteredProjectors,
  projectMeetingsForExtractPdf,
  projectMeetingsForTranscribeMeeting,
} from "../../src/projectors/index.js";
import {
  MEETING_WITHOUT_EVENT_ID,
  MEETING_WITH_EVENT_ID,
} from "./_harness.js";

function typed(sourceType: string): TranscriptionSource {
  return { sourceType, sourceConfig: {} };
}

describe("projectMeetingsForExtractPdf", () => {
  it("dispatches to projectAttachmentItems when source=attachments", () => {
    const items = projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], {
      source: "attachments",
    });
    expect(items).toHaveLength(3);
  });

  it("dispatches to projectMinutesItems when source=minutes", () => {
    const items = projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], {
      source: "minutes",
    });
    expect(items).toHaveLength(1);

    const expectedKey =
      `${MEETING_WITH_EVENT_ID.minutesUrl}|${MEETING_WITH_EVENT_ID.contentDigest}`;
    expect(items[0]?.key).toBe(expectedKey);
    expect(items[0]?.dedupKey).toBe(expectedKey);
  });

  it("dispatches to projectAgendaItems when source=agenda", () => {
    const items = projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], {
      source: "agenda",
    });
    expect(items).toHaveLength(1);
    const expectedKey =
      `${MEETING_WITH_EVENT_ID.agendaExtractUrl}|${MEETING_WITH_EVENT_ID.contentDigest}`;
    expect(items[0]?.key).toBe(expectedKey);
    expect(items[0]?.dedupKey).toBe(expectedKey);
  });

  it("throws when actionConfig.source is missing", () => {
    expect(() => projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], {})).toThrow(
      'actionConfig.source must be one of "attachments", "minutes", "agenda", got undefined',
    );
  });

  it("throws on an unknown source slug, naming every admitted one", () => {
    expect(() =>
      projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], { source: "bogus" }),
    ).toThrow(
      'actionConfig.source must be one of "attachments", "minutes", "agenda", got "bogus"',
    );
  });

  it("throws on a non-string source, naming its type", () => {
    expect(() =>
      projectMeetingsForExtractPdf([MEETING_WITH_EVENT_ID], { source: 42 }),
    ).toThrow(
      'actionConfig.source must be one of "attachments", "minutes", "agenda", got number',
    );
  });
});

describe("projectMeetingsForTranscribeMeeting", () => {
  it("emits one item per meeting with a videoUrl, keyed by clipId when present", () => {
    const items = projectMeetingsForTranscribeMeeting(
      [MEETING_WITH_EVENT_ID, MEETING_WITHOUT_EVENT_ID],
      {},
      typed("granicus_structural"),
    );
    expect(items).toHaveLength(1);
    const first = items[0];
    if (first === undefined) throw new Error("expected one transcribe item");
    expect(first.key).toBe("7000");
    expect(first.url).toBe(MEETING_WITH_EVENT_ID.videoUrl);
    expect(first.metadata["clipId"]).toBe("7000");
  });

  it("throws, naming its source's key, when the meeting carries no key of that type (no URL fallback; test claim on )", () => {

    const meeting: ParsedMeeting = {
      ...MEETING_WITH_EVENT_ID,
      platformKeys: Object.freeze([]),
    };
    expect(() =>
      projectMeetingsForTranscribeMeeting([meeting], {}, typed("granicus_structural")),
    ).toThrow(
      /^projectMeetingsForTranscribeMeeting: meeting carries no granicus_clip_id key, the key granicus_structural meetings are transcribed under — orchestrator for "granicus" regressed; refusing to project a URL-keyed transcribe item/,
    );
  });

  it("throws when the meeting carries only off-priority platform-key types (event_id alone)", () => {

    const meeting: ParsedMeeting = {
      ...MEETING_WITH_EVENT_ID,
      platformKeys: Object.freeze(
        MEETING_WITH_EVENT_ID.platformKeys.filter(
          (k) => k.keyType !== PlatformKeyType.GranicusClipId,
        ),
      ),
    };
    expect(meeting.platformKeys.map((k) => k.keyType)).toEqual([
      "granicus_event_id",
    ]);
    expect(() =>
      projectMeetingsForTranscribeMeeting([meeting], {}, typed("granicus_structural")),
    ).toThrow(/platformKeyTypes.*granicus_event_id/);
  });

  it("keys a govAccess archive row by its govaccess_document_id, not its Granicus recording", () => {

    const meeting: ParsedMeeting = finalizeParsedMeeting({
      jurisdiction: "costa-mesa",
      bodySlug: "council",
      platform: MeetingPlatform.Granicus,
      date: "2021-08-24",
      startTime: null,
      location: null,
      meetingType: MeetingType.Regular,
      name: "City Council",
      agendaUrl: "https://www.costamesaca.gov/home/showpublisheddocument/48986/637649934650130000",
      agendaExtractUrl: "https://www.costamesaca.gov/home/showpublisheddocument/48986/637649934650130000",
      minutesUrl: "https://www.costamesaca.gov/home/showpublisheddocument/49268/637674067108970000",
      videoUrl: "https://costamesa.granicus.com/player/clip/3760?view_id=10&redirect=true",
      platformKeys: Object.freeze([
        Object.freeze({ keyType: PlatformKeyType.GovaccessDocumentId, keyValue: "48986" }),
      ]),
      agendaItems: Object.freeze([]),
      minutesText: null,
      unplacedDocuments: null,
      documentAccess: OPEN_DOWNLOAD_ACCESS,
    });
    const items = projectMeetingsForTranscribeMeeting([meeting], {}, typed("govaccess_archive_structural"));
    expect(items.map((item) => [item.key, item.url, item.metadata["clipId"]])).toEqual([
      ["48986", meeting.videoUrl, undefined],
    ]);
  });

  it("prefers granicus_clip_id over granicus_event_id when both are present", () => {

    expect(
      MEETING_WITH_EVENT_ID.platformKeys.map((k) => k.keyType).sort(),
    ).toEqual(["granicus_clip_id", "granicus_event_id"]);
    const items = projectMeetingsForTranscribeMeeting(
      [MEETING_WITH_EVENT_ID],
      {},
      typed("granicus_structural"),
    );
    expect(items[0]?.key).toBe("7000");
  });

  it("keys a CivicClerk and an eScribe meeting by their own platform ids", () => {

    const recorded = (
      platform: MeetingPlatform,
      jurisdiction: string,
      videoUrl: string,
      keyType: PlatformKeyType,
      keyValue: string,
    ): ParsedMeeting =>
      finalizeParsedMeeting({
        jurisdiction,
        bodySlug: "council",
        platform,
        date: "2025-06-17",
        startTime: null,
        location: null,
        meetingType: MeetingType.Regular,
        name: "City Council Regular Meeting",
        agendaUrl: null,
        agendaExtractUrl: null,
        minutesUrl: null,
        videoUrl,
        platformKeys: Object.freeze([Object.freeze({ keyType, keyValue })]),
        agendaItems: Object.freeze([]),
        minutesText: null,
        unplacedDocuments: null,
        documentAccess: OPEN_DOWNLOAD_ACCESS,
      });
    const fountainValley = recorded(
      MeetingPlatform.CivicClerk,
      "fountain-valley",
      "https://fountainvalley.granicus.com/MediaPlayer.php?clip_id=333",
      PlatformKeyType.CivicClerkEventId,
      "1187",
    );
    const yorbaLinda = recorded(
      MeetingPlatform.Escribe,
      "yorba-linda",
      "https://pub-yorbalinda.escribemeetings.com/Players/ISIStandAlonePlayer.aspx?Id=00afcbc7-7790-7110-0956-831746b76b10",
      PlatformKeyType.EscribeMeetingId,
      "00afcbc7-7790-7110-0956-831746b76b10",
    );
    expect(
      [
        ...projectMeetingsForTranscribeMeeting([fountainValley], {}, typed("civicclerk_structural")),
        ...projectMeetingsForTranscribeMeeting([yorbaLinda], {}, typed("escribe_structural")),
      ].map((item) => [item.key, item.url]),
    ).toEqual([
      ["1187", "https://fountainvalley.granicus.com/MediaPlayer.php?clip_id=333"],
      [
        "00afcbc7-7790-7110-0956-831746b76b10",
        "https://pub-yorbalinda.escribemeetings.com/Players/ISIStandAlonePlayer.aspx?Id=00afcbc7-7790-7110-0956-831746b76b10",
      ],
    ]);
  });

  it("refuses a source type that lists no meetings, before reading any", () => {
    expect(() => projectMeetingsForTranscribeMeeting([MEETING_WITH_EVENT_ID], {}, typed("onbase_obpa"))).toThrow(
      /^TRANSCRIBE_SOURCE_UNKEYED: source type 'onbase_obpa' lists neither meetings nor recordings/,
    );
  });

  it("skips meetings whose videoUrl is null", () => {
    expect(projectMeetingsForTranscribeMeeting([MEETING_WITHOUT_EVENT_ID], {}, typed("granicus_structural"))).toEqual([]);
  });

  it("threads a non-empty videoPassword into item.metadata", () => {
    const meeting: ParsedMeeting = {
      ...MEETING_WITH_EVENT_ID,
      videoPassword: "abc!123",
    };
    const items = projectMeetingsForTranscribeMeeting([meeting], {}, typed("granicus_structural"));
    expect(items[0]?.metadata["videoPassword"]).toBe("abc!123");
  });

  it("omits the videoPassword key when the meeting has the universal empty-string default", () => {
    expect(MEETING_WITH_EVENT_ID.videoPassword).toBe("");
    const items = projectMeetingsForTranscribeMeeting([MEETING_WITH_EVENT_ID], {}, typed("granicus_structural"));
    expect(items[0]?.metadata["videoPassword"]).toBeUndefined();
  });
});

describe("getMeetingsToItemsProjector + listRegisteredProjectors", () => {
  it("returns the configured projector for each known action type", () => {
    const projectors = listRegisteredProjectors();
    const sorted = [...projectors].sort();
    expect(sorted).toEqual(
      [
        "extract_pdf",
        "transcribe_meeting",
      ].sort(),
    );
  });

  it("each registered slug resolves to a projector returning [] for empty meetings", () => {

    const configs: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
      extract_pdf: { source: "attachments" },
      transcribe_meeting: {},
    };
    for (const slug of listRegisteredProjectors()) {
      const p = getMeetingsToItemsProjector(slug);
      const cfg = configs[slug];
      if (cfg === undefined) {
        throw new Error(`test fixture missing config for projector "${slug}"`);
      }
      expect(p([], cfg, typed("granicus_structural"))).toEqual([]);
    }
  });

  it("throws when no projector is registered for the action type", () => {
    expect(() => getMeetingsToItemsProjector("unknown_action")).toThrow(
      /No meetings→items projector registered for action type "unknown_action"/,
    );
  });
});

