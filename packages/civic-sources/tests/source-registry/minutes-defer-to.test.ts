import { describe, expect, it } from "vitest";
import { MeetingPlatform, PlatformKeyType, SourceType } from "@councilalerts/shared";

import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";
import { SOURCE_REGISTRY } from "../../src/source-registry/index.js";
import {
  assertMinutesSourceDeclared,
  listMinutesSourceViolations,
  minutesDeferToForWatcher,
} from "../../src/source-registry/types/minutes-source.js";
import type { RegisteredBody } from "../../src/source-registry/types/body.js";
import type { RegisteredMeetingSource } from "../../src/source-registry/types/flood-control.js";

function source(watcherName: string): RegisteredMeetingSource {
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName,
    sourceType: SourceType.GranicusStructural,
    sourceConfig: {},
    pollIntervalMinutes: 1440,
    actions: [],
    bodyName: "Testville City Council",
    platform: MeetingPlatform.Granicus,
    viewId: 2,
    bodyType: "council",
  };
}

function council(watcherNames: readonly string[] | undefined, owner?: string): RegisteredBody {
  const body: RegisteredBody = {
    jurisdiction: "testville",
    body: "council",
    notes: "test fixture",
    ingestionTier: "full",
    categories: [],
    ...(watcherNames === undefined ? {} : { meetingSources: watcherNames.map(source) }),
  };
  return owner === undefined
    ? body
    : { ...body, minutesSource: { watcherName: owner, keyType: PlatformKeyType.GranicusClipId, evidence: "fixture" } };
}

describe("minutes owners in SOURCE_REGISTRY", () => {
  it("leaves no body with two or more meeting sources without a declared owner, and says how many it examined", () => {
    const multiSource = SOURCE_REGISTRY.filter((body) => (body.meetingSources ?? []).length >= 2);
    expect(SOURCE_REGISTRY.flatMap((body) => listMinutesSourceViolations(body))).toEqual([]);

    expect(multiSource.map((body) => `${body.jurisdiction}.${body.body}`).sort()).toEqual([
      "brea.council",
      "buena-park.council",
      "city-of-orange.council",
      "costa-mesa.council",
      "fullerton.council",
      "huntington-beach.council",
      "la-habra.council",
      "la-palma.council",
      "laguna-beach.council",
      "mission-viejo.council",
      "newport-beach.council",
      "san-clemente.council",
      "westminster.council",
    ]);
  });

  it("declares each multi-source minutes owner with the key type it writes", () => {
    const declared = SOURCE_REGISTRY.flatMap((body) =>
      body.minutesSource === undefined
        ? []
        : [[`${body.jurisdiction}.${body.body}`, body.minutesSource.watcherName, body.minutesSource.keyType]],
    );
    expect([...declared].sort((one, other) => String(one[0]).localeCompare(String(other[0])))).toEqual([
      ["brea.council", "brea-council-laserfiche-portal", PlatformKeyType.LaserfichePortalMeeting],
      ["buena-park.council", "buena-park-council-laserfiche-portal", PlatformKeyType.LaserfichePortalMeeting],
      ["city-of-orange.council", "city-of-orange-council-legistar", PlatformKeyType.LegistarEventId],
      ["costa-mesa.council", "costa-mesa-council-granicus", PlatformKeyType.GovaccessDocumentId],
      ["fullerton.council", "fullerton-council-legistar", PlatformKeyType.LegistarEventId],
      ["huntington-beach.council", "huntington-beach-council-legistar", PlatformKeyType.LegistarEventId],
      ["la-habra.council", "la-habra-council-civicplus", PlatformKeyType.CivicplusMeetingId],
      ["la-palma.council", "la-palma-council-civicclerk", PlatformKeyType.CivicClerkEventId],
      ["laguna-beach.council", "laguna-beach-council-granicus", PlatformKeyType.GranicusClipId],
      ["mission-viejo.council", "mission-viejo-council-granicus", PlatformKeyType.GranicusClipId],
      ["newport-beach.council", "newport-beach-council-laserfiche-portal", PlatformKeyType.LaserficheMeetingFolder],
      ["san-clemente.council", "san-clemente-council-civicplus", PlatformKeyType.CivicplusMeetingId],
      ["westminster.council", "westminster-council-granicus", PlatformKeyType.GranicusClipId],
    ]);
  });

  it("gives Westminster's Legistar source the Granicus clip key to defer to, and its Granicus source none", () => {
    expect(minutesDeferToForWatcher(SOURCE_REGISTRY, "westminster-council-legistar")).toBe(PlatformKeyType.GranicusClipId);
    expect(minutesDeferToForWatcher(SOURCE_REGISTRY, "westminster-council-granicus")).toBeNull();
    expect(minutesDeferToForWatcher(SOURCE_REGISTRY, "la-habra-council-destiny")).toBe(PlatformKeyType.CivicplusMeetingId);
  });
});

describe("minutesDeferToForWatcher", () => {
  const registry = [council(["testville-council-granicus", "testville-council-legistar"], "testville-council-granicus")];

  it("names the owner's key type for every other source of the body", () => {
    expect(minutesDeferToForWatcher(registry, "testville-council-legistar")).toBe(PlatformKeyType.GranicusClipId);
  });

  it("names none for the owner itself", () => {
    expect(minutesDeferToForWatcher(registry, "testville-council-granicus")).toBeNull();
  });

  it("names none for a body that declares no owner, and for a watcher no body declares", () => {
    expect(minutesDeferToForWatcher([council(["testville-council-granicus"])], "testville-council-granicus")).toBeNull();
    expect(minutesDeferToForWatcher(registry, "created-at-runtime")).toBeNull();
    expect(minutesDeferToForWatcher([council(undefined), ...registry], "testville-council-legistar")).toBe(
      PlatformKeyType.GranicusClipId,
    );
  });
});

describe("listMinutesSourceViolations", () => {
  it("refuses a body with two meeting sources and no owner, naming both", () => {
    expect(listMinutesSourceViolations(council(["testville-council-granicus", "testville-council-legistar"]))).toEqual([
      "testville.council: its 2 meeting sources (testville-council-granicus, testville-council-legistar) declare no " +
        "minutesSource, so each poll rewrites a meeting both list with that source's minutes. Name the source that " +
        "posts the body's own minutes, with the key type it writes and what was measured.",
    ]);
  });

  it("refuses an owner that is not one of the body's meeting sources", () => {
    expect(
      listMinutesSourceViolations(council(["testville-council-granicus", "testville-council-legistar"], "testville-council-onbase")),
    ).toEqual([
      "testville.council: minutesSource names testville-council-onbase, which is not one of its meeting sources " +
        "(testville-council-granicus, testville-council-legistar).",
    ]);
  });

  it("refuses an owner on a body with one meeting source or none", () => {
    expect(listMinutesSourceViolations(council(["testville-council-granicus"], "testville-council-granicus"))).toEqual([
      "testville.council: minutesSource names testville-council-granicus, but the body has 1 meeting source(s) and no " +
        "other source to defer to it.",
    ]);
    expect(listMinutesSourceViolations(council(undefined, "testville-council-granicus"))).toEqual([
      "testville.council: minutesSource names testville-council-granicus, but the body has 0 meeting source(s) and no " +
        "other source to defer to it.",
    ]);
  });

  it("refuses an owner declared with blank evidence, beside any other violation", () => {
    const blank = (body: RegisteredBody, evidence: string): RegisteredBody => {
      const owner = body.minutesSource;
      if (owner === undefined) throw new Error("fixture declares no owner");
      return { ...body, minutesSource: { ...owner, evidence } };
    };
    const pair = ["testville-council-granicus", "testville-council-legistar"];
    expect(listMinutesSourceViolations(blank(council(pair, "testville-council-granicus"), " \n"))).toEqual([
      "testville.council: minutesSource names testville-council-granicus with no evidence of which source posts the " +
        "body's own minutes.",
    ]);
    expect(() => assertMinutesSourceDeclared(blank(council(pair, "testville-council-onbase"), ""))).toThrow(
      "assertMinutesSourceDeclared: testville.council: minutesSource names testville-council-onbase, which is not one " +
        "of its meeting sources (testville-council-granicus, testville-council-legistar).\n" +
        "testville.council: minutesSource names testville-council-onbase with no evidence of which source posts the " +
        "body's own minutes.",
    );
  });

  it("passes a body with one source and no owner, a body with none, and a two-source body naming one of its own", () => {
    expect(listMinutesSourceViolations(council(["testville-council-granicus"]))).toEqual([]);
    expect(listMinutesSourceViolations(council(undefined))).toEqual([]);
    expect(
      listMinutesSourceViolations(
        council(["testville-council-granicus", "testville-council-legistar"], "testville-council-legistar"),
      ),
    ).toEqual([]);
  });

  it("treats a schedule-tier body as out of scope, deferring to listIngestionTierViolations", () => {
    const schedulePair: RegisteredBody = {
      ...council(["testville-council-granicus", "testville-council-legistar"]),
      ingestionTier: "schedule",
    };
    expect(listMinutesSourceViolations(schedulePair)).toEqual([]);
    expect(assertMinutesSourceDeclared(schedulePair)).toBeUndefined();
  });
});

describe("assertMinutesSourceDeclared", () => {
  it("throws every violation of a two-source body with no owner", () => {
    expect(() => assertMinutesSourceDeclared(council(["testville-council-granicus", "testville-council-legistar"]))).toThrow(
      /^assertMinutesSourceDeclared: testville\.council: its 2 meeting sources/,
    );
  });

  it("returns for a body whose declaration holds", () => {
    expect(
      assertMinutesSourceDeclared(
        council(["testville-council-granicus", "testville-council-legistar"], "testville-council-granicus"),
      ),
    ).toBeUndefined();
  });
});
