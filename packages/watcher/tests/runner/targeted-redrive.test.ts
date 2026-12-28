import { describe, expect, it } from "vitest";
import {
  finalizeParsedMeeting,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  type ParsedMeeting,
} from "@councilalerts/civic-sources";
import type { ResolvedTargetedMeeting } from "@councilalerts/db";
import {
  knownPlatformKeyMember,
  MeetingPlatform,
  PlatformKeyType,
  SourceType,
} from "@councilalerts/shared";
import { registerParser } from "../../src/parsers/registry.js";
import { runWatcher } from "../../src/runner/index.js";
import {
  assertAllTargetsPresent,
  MAX_TARGETED_REDRIVE_KEYS,
  parseTargetedRedriveKeys,
  resolveTargetBody,
  selectTargetedMeetings,
  subtractPlatformKeys,
} from "../../src/runner/targeted-redrive.js";
import { buildFakeWatcher } from "../_fake-watcher.js";
import {
  actionCtx,
  buildConfig,
  installRunnerFixture,
  ITEM_A,
  parserCtx,
} from "./_harness.js";

installRunnerFixture();

function makeMeeting(
  id: string,
  date: string,
  name: string,
  overrides: Partial<ParsedMeeting> = {},
): ParsedMeeting {
  return finalizeParsedMeeting({
    jurisdiction: "gardengrove",
    bodySlug: "council",
    platform: MeetingPlatform.ProvoxIcompass,
    date,
    startTime: null,
    location: null,
    meetingType: MeetingType.ClosedSession,
    name,
    agendaUrl: `https://agendasuite.org/iip/gardengrove/meeting/details/${id}`,
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: [{ keyType: PlatformKeyType.ProvoxMeetingId, keyValue: id }],
    agendaItems: [
      {
        number: "1",
        title: "Call to Order",
        section: null,
        action: null,
        description: null,
        attachments: [],
      },
    ],
    minutesText: null,
    unplacedDocuments: [],
    documentAccess: OPEN_DOWNLOAD_ACCESS,
    ...overrides,
  });
}

function resolvedTarget(
  meetingId: number,
  date: string,
  keys: readonly string[],
  isPrimary = true,
): ResolvedTargetedMeeting {
  return Object.freeze({
    meetingId,
    date,
    isPrimary,
    storedKeys: Object.freeze([...keys]),
  });
}

describe("targeted-redrive helpers", () => {
  it("parseTargetedRedriveKeys validates format, duplicates, empty lists, and limits", () => {
    const valid = parseTargetedRedriveKeys(
      ["provox_meeting_id:1040", "laserfiche_portal_meeting:2023-04-25 5PM"],
      100,
    );
    expect(valid).toEqual([
      "provox_meeting_id:1040",
      "laserfiche_portal_meeting:2023-04-25 5PM",
    ]);

    expect(() => parseTargetedRedriveKeys([], 100)).toThrow("TARGETED_REDRIVE_EMPTY");
    expect(() => parseTargetedRedriveKeys(["no-colon"], 100)).toThrow("TARGETED_REDRIVE_INVALID_KEY");
    expect(() => parseTargetedRedriveKeys([":1040"], 100)).toThrow("TARGETED_REDRIVE_INVALID_KEY");
    expect(() => parseTargetedRedriveKeys(["bogus_key_type:1040"], 100)).toThrow("TARGETED_REDRIVE_INVALID_KEY");
    expect(() => parseTargetedRedriveKeys(["provox_meeting_id:"], 100)).toThrow("TARGETED_REDRIVE_INVALID_KEY");
    expect(() => parseTargetedRedriveKeys(["provox_meeting_id: 1040"], 100)).toThrow("TARGETED_REDRIVE_INVALID_KEY");
    expect(() =>
      parseTargetedRedriveKeys(["provox_meeting_id:1040", "provox_meeting_id:1040"], 100),
    ).toThrow("TARGETED_REDRIVE_DUPLICATE_KEY");

    const over100 = Array.from(
      { length: MAX_TARGETED_REDRIVE_KEYS + 1 },
      (_, idx) => `provox_meeting_id:${String(idx + 1)}`,
    );
    expect(() => parseTargetedRedriveKeys(over100, null)).toThrow("TARGETED_REDRIVE_OVER_LIMIT");
    expect(() =>
      parseTargetedRedriveKeys(["provox_meeting_id:1", "provox_meeting_id:2", "provox_meeting_id:3"], 2),
    ).toThrow("maximum per run is 2");
  });

  it("resolveTargetBody extracts jurisdiction and bodySlug and refuses missing or blank values", () => {
    expect(
      resolveTargetBody({ jurisdiction: "gardengrove", bodySlug: "council" }, "gg"),
    ).toEqual({ jurisdiction: "gardengrove", bodySlug: "council" });
    expect(() => resolveTargetBody({}, "gg")).toThrow("TARGETED_REDRIVE_BODY_UNCONFIGURED");
    expect(() => resolveTargetBody({ jurisdiction: "", bodySlug: "council" }, "gg")).toThrow(
      "TARGETED_REDRIVE_BODY_UNCONFIGURED",
    );
    expect(() => resolveTargetBody({ jurisdiction: "gardengrove", bodySlug: 42 }, "gg")).toThrow(
      "TARGETED_REDRIVE_BODY_UNCONFIGURED",
    );
  });

  it("subtractPlatformKeys removes every excluded key while keeping all other known keys", () => {
    const k1 = knownPlatformKeyMember(PlatformKeyType.GranicusClipId, "101");
    const k2 = knownPlatformKeyMember(PlatformKeyType.GranicusEventId, "202");
    const k3 = knownPlatformKeyMember(PlatformKeyType.GranicusClipId, "303");
    const remaining = subtractPlatformKeys(new Set([k1, k2, k3]), new Set([k1, k2]));
    expect([...remaining]).toEqual([k3]);
  });

  it("selectTargetedMeetings and assertAllTargetsPresent diagnose every drop stage by name", () => {
    const kept = makeMeeting("1040", "2020-01-28", "City Council");
    const testDropped = makeMeeting("1041", "2020-01-28", "TEST Meeting");
    const scheduleDropped = makeMeeting("1042", "2020-01-28", "City Council");
    const floorDropped = makeMeeting("1043", "2019-12-10", "City Council");
    const capDropped = makeMeeting("1044", "2020-01-28", "City Council");
    const other = makeMeeting("1038", "2020-01-28", "City Council");

    expect(selectTargetedMeetings([kept, other], new Set(["provox_meeting_id:1040"]))).toEqual([kept]);

    assertAllTargetsPresent(
      [resolvedTarget(1, "2020-01-28", ["provox_meeting_id:1040"])],
      {
        rawParsed: [kept],
        testMeetings: [],
        afterScheduleTier: [kept],
        afterFilters: [kept],
        archiveFloorDate: "2020-01-01",
        dispatchMaxPerRun: 50,
      },
      "gg-watcher",
    );

    expect(() =>
      assertAllTargetsPresent(
        [
          resolvedTarget(1, "2020-01-28", ["provox_meeting_id:1040"]),
          resolvedTarget(2, "2020-01-28", ["provox_meeting_id:9999"]),
          resolvedTarget(3, "2020-01-28", ["provox_meeting_id:1041"]),
          resolvedTarget(4, "2020-01-28", ["provox_meeting_id:1042"]),
          resolvedTarget(5, "2019-12-10", ["provox_meeting_id:1043"]),
          resolvedTarget(6, "2020-01-28", ["provox_meeting_id:1044"]),
        ],
        {
          rawParsed: [kept, testDropped, scheduleDropped, floorDropped, capDropped],
          testMeetings: [testDropped],
          afterScheduleTier: [kept, floorDropped, capDropped],
          afterFilters: [kept],
          archiveFloorDate: "2020-01-01",
          dispatchMaxPerRun: 1,
        },
        "gg-watcher",
      ),
    ).toThrow(
      'TARGETED_REDRIVE_UNKNOWN_KEYS: watcher "gg-watcher" did not keep target meeting(s): ' +
        "provox_meeting_id:9999 (not emitted by parser), " +
        "provox_meeting_id:1041 (dropped by test-meeting filter), " +
        "provox_meeting_id:1042 (dropped by schedule-tier horizon), " +
        "provox_meeting_id:1043 (dropped by archive floor (2020-01-01)), " +
        "provox_meeting_id:1044 (dropped by dispatchMaxPerRun (1))",
    );
  });
});

describe("runWatcher targeted redrive pre-DB guards", () => {
  it("refuses redrivePlatformKeys without redrive=true, on items-kind watchers, and without body config", async () => {
    registerParser(SourceType.ProvoxStructural, { kind: "meetings", fn: async () => [] });
    registerParser(SourceType.YoutubeChannel, { kind: "items", fn: async () => [ITEM_A] });
    const client = buildFakeWatcher();

    await expect(
      runWatcher(
        buildConfig({ sourceType: SourceType.ProvoxStructural }),
        client,
        parserCtx,
        actionCtx,
        { dryRun: true, redrive: false, redrivePlatformKeys: ["provox_meeting_id:1040"] },
      ),
    ).rejects.toThrow("TARGETED_REDRIVE_REQUIRES_REDRIVE");

    await expect(
      runWatcher(
        buildConfig({ sourceType: SourceType.YoutubeChannel }),
        client,
        parserCtx,
        actionCtx,
        { dryRun: true, redrive: true, redrivePlatformKeys: ["provox_meeting_id:1040"] },
      ),
    ).rejects.toThrow("TARGETED_REDRIVE_MEETINGS_ONLY");

    await expect(
      runWatcher(
        buildConfig({ sourceType: SourceType.ProvoxStructural, sourceConfig: {} }),
        client,
        parserCtx,
        actionCtx,
        { dryRun: true, redrive: true, redrivePlatformKeys: ["provox_meeting_id:1040"] },
      ),
    ).rejects.toThrow("TARGETED_REDRIVE_BODY_UNCONFIGURED");
  });
});
