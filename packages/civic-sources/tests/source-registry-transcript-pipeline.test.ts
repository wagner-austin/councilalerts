import { describe, expect, it } from "vitest";
import { MeetingPlatform, SourceType } from "@councilalerts/shared";

import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../src/source-registry/types/structural-parsers.js";
import { SOURCE_REGISTRY } from "../src/source-registry/index.js";
import {
  TRANSCRIPT_DOC_TYPE,
  assertTranscriptPipeline,
  listTranscriptPipelineViolations,
} from "../src/source-registry/types/transcript-pipeline.js";
import { type RegisteredBody } from "../src/source-registry/types/body.js";
import { type RegisteredMeetingSource } from "../src/source-registry/types/flood-control.js";
import {
  type RegisteredWatcherAction,
  type RegisteredWatcherSeed,
} from "../src/source-registry/types/shapes.js";
import { reconciliationActions } from "../src/source-registry/builders/index.js";
import { OC_CITY_JURISDICTIONS } from "../src/source-registry/oc-city-councils/cities.js";

const INGEST: RegisteredWatcherAction = { type: "ingest_meeting", config: { platform: "civicclerk", jurisdiction: "testville" } };
const TRANSCRIBE: RegisteredWatcherAction = { type: "transcribe_meeting", config: { bodySlug: "council", jurisdiction: "testville" } };
const REDRIVE: RegisteredWatcherAction = {
  type: "redrive_failed_transcriptions",
  config: { bodySlug: "council", jurisdiction: "testville" },
};
const TRANSCRIPT_CATEGORY = { docType: "transcript", description: "Testville City Council meeting transcript" };

function source(watcherName: string, actions: readonly RegisteredWatcherAction[]): RegisteredMeetingSource {
  return {
    tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
    watcherName,
    sourceType: SourceType.CivicClerkStructural,
    sourceConfig: { jurisdiction: "testville", bodySlug: "council" },
    pollIntervalMinutes: 240,
    actions,
    bodyName: "City Council",
    platform: MeetingPlatform.CivicClerk,
    viewId: null,
    bodyType: "council",
  };
}

function council(
  categories: RegisteredBody["categories"],
  meetingSources: readonly RegisteredMeetingSource[],
  documentSources?: RegisteredBody["documentSources"],
): RegisteredBody {
  const body: RegisteredBody = {
    jurisdiction: "testville",
    body: "council",
    notes: "test",
    ingestionTier: "full",
    categories,
    meetingSources,
  };
  return documentSources === undefined ? body : { ...body, documentSources };
}

describe("listTranscriptPipelineViolations", () => {
  it("passes every body the registry declares", () => {

    const failing = SOURCE_REGISTRY.flatMap((body) => listTranscriptPipelineViolations(body));
    expect(failing).toEqual([]);
  });

  it("holds each of the 34 Orange County councils: every one ingests, transcribes and declares the category", () => {
    expect(OC_CITY_JURISDICTIONS.length).toBe(34);
    const councils = OC_CITY_JURISDICTIONS.map((jurisdiction) =>
      SOURCE_REGISTRY.find((body) => body.jurisdiction === jurisdiction && body.body === "council"),
    );
    const summary = councils.map((body) => ({
      council: `${body?.jurisdiction}.${body?.body}`,
      violations: body === undefined ? ["absent"] : listTranscriptPipelineViolations(body),
      transcript: body?.categories.some((category) => category.docType === "transcript"),
      transcribingSources: (body?.meetingSources ?? []).filter((source) =>
        source.actions.some((action) => action.type === "transcribe_meeting"),
      ).length,
    }));
    expect(summary.filter((row) => row.violations.length > 0 || row.transcript !== true || row.transcribingSources === 0)).toEqual([]);
  });

  it("passes a source taking the reconciliation actions, with the category", () => {
    expect(TRANSCRIPT_DOC_TYPE).toBe("transcript");
    const body = council([TRANSCRIPT_CATEGORY], [source("testville-council-civicclerk", [INGEST, ...reconciliationActions("testville", "council")])]);
    expect(listTranscriptPipelineViolations(body)).toEqual([]);
    expect(assertTranscriptPipeline(body)).toBeUndefined();
  });

  it("asks an ingesting body for its transcript category before it transcribes, and throws every violation a line each", () => {
    const body = council([], [source("testville-council-civicclerk", [INGEST])]);
    const missing = (actionType: string): string =>
      `TRANSCRIPT_ACTION_MISSING: testville.council: watcher "testville-council-civicclerk" ingests meetings but declares no ` +
      `${actionType}, so the recordings its meetings hold are never transcribed. ` +
      'Fix: take the body\'s actions from reconciliationActions("testville", "council").';
    const violations = [
      missing("transcribe_meeting"),
      missing("redrive_failed_transcriptions"),
      'TRANSCRIPT_CATEGORY_MISSING: testville.council transcribes meeting recordings but declares no "transcript" ' +
        "category, so the transcriber refuses every transcript as an unregistered category slug. " +
        'Fix: add {docType: "transcript", description: ...} to its categories.',
    ];
    expect(listTranscriptPipelineViolations(body)).toEqual(violations);
    expect(() => assertTranscriptPipeline(body)).toThrow(new Error(`assertTranscriptPipeline: ${violations.join("\n")}`));
  });

  it("names each transcription action an ingesting source lacks", () => {
    const body = council([TRANSCRIPT_CATEGORY], [source("testville-council-civicclerk", [INGEST])]);
    const fix = 'Fix: take the body\'s actions from reconciliationActions("testville", "council").';
    expect(listTranscriptPipelineViolations(body)).toEqual([
      'TRANSCRIPT_ACTION_MISSING: testville.council: watcher "testville-council-civicclerk" ingests meetings but declares no ' +
        `transcribe_meeting, so the recordings its meetings hold are never transcribed. ${fix}`,
      'TRANSCRIPT_ACTION_MISSING: testville.council: watcher "testville-council-civicclerk" ingests meetings but declares no ' +
        `redrive_failed_transcriptions, so the recordings its meetings hold are never transcribed. ${fix}`,
    ]);
  });

  it("holds every ingesting source, not one per body: a sibling's transcription does not reach its meetings", () => {
    const body = council(
      [TRANSCRIPT_CATEGORY],
      [source("testville-council-civicclerk", [INGEST, TRANSCRIBE, REDRIVE]), source("testville-council-granicus", [INGEST, TRANSCRIBE])],
    );
    expect(listTranscriptPipelineViolations(body)).toEqual([
      'TRANSCRIPT_ACTION_MISSING: testville.council: watcher "testville-council-granicus" ingests meetings but declares no ' +
        "redrive_failed_transcriptions, so the recordings its meetings hold are never transcribed. " +
        'Fix: take the body\'s actions from reconciliationActions("testville", "council").',
    ]);
  });

  it("asks a source that transcribes without ingesting for its redrive: a feed's failed recordings are otherwise never sent again", () => {
    const youtube = {
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "testville-council-youtube",
      sourceType: SourceType.YoutubeChannel,
      sourceConfig: { channelId: "UC0" },
      pollIntervalMinutes: 360,
      actions: [TRANSCRIBE],
    };
    const body = council([TRANSCRIPT_CATEGORY], [], [youtube]);
    expect(listTranscriptPipelineViolations(body)).toEqual([
      'TRANSCRIPT_REDRIVE_MISSING: testville.council: watcher "testville-council-youtube" transcribes but declares no ' +
        "redrive_failed_transcriptions, so a recording whose transcription failed is never submitted again. " +
        'Fix: declare {type: "redrive_failed_transcriptions", config: {bodySlug: "council", jurisdiction: "testville"}} ' +
        "beside its transcribe_meeting.",
    ]);
    expect(listTranscriptPipelineViolations(council([TRANSCRIPT_CATEGORY], [], [{ ...youtube, actions: [TRANSCRIBE, REDRIVE] }]))).toEqual([]);
  });

  it("names a transcription action bound to another body, on a meeting or a document source", () => {
    const elsewhere: RegisteredWatcherAction = { type: "transcribe_meeting", config: { bodySlug: "planning", jurisdiction: "testville" } };
    const otherCity: RegisteredWatcherAction = {
      type: "redrive_failed_transcriptions",
      config: { bodySlug: "council", jurisdiction: "otherton" },
    };
    const youtube = {
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "testville-council-youtube",
      sourceType: SourceType.YoutubeChannel,
      sourceConfig: { channelId: "UC0" },
      pollIntervalMinutes: 360,
      actions: [elsewhere, REDRIVE],
    };
    const body = council([TRANSCRIPT_CATEGORY], [source("testville-council-civicclerk", [INGEST, TRANSCRIBE, otherCity])], [youtube]);
    expect(listTranscriptPipelineViolations(body)).toEqual([
      'TRANSCRIPT_ACTION_MISBOUND: testville.council: watcher "testville-council-civicclerk" declares redrive_failed_transcriptions with ' +
        '{bodySlug: "council", jurisdiction: "otherton"}, which files its transcripts under another body; ' +
        'expected {bodySlug: "council", jurisdiction: "testville"}.',
      'TRANSCRIPT_ACTION_MISBOUND: testville.council: watcher "testville-council-youtube" declares transcribe_meeting with ' +
        '{bodySlug: "planning", jurisdiction: "testville"}, which files its transcripts under another body; ' +
        'expected {bodySlug: "council", jurisdiction: "testville"}.',
    ]);
  });

  it("names the missing category for an ingesting body and for a body only a video source transcribes", () => {
    const missing =
      'TRANSCRIPT_CATEGORY_MISSING: testville.council transcribes meeting recordings but declares no "transcript" category, ' +
      "so the transcriber refuses every transcript as an unregistered category slug. " +
      'Fix: add {docType: "transcript", description: ...} to its categories.';
    const agenda = { docType: "agenda", description: "Testville City Council agenda" };
    expect(listTranscriptPipelineViolations(council([agenda], [source("testville-council-civicclerk", [INGEST, TRANSCRIBE, REDRIVE])]))).toEqual([
      missing,
    ]);
    const videos = {
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "testville-council-videos",
      sourceType: SourceType.YoutubeChannel,
      sourceConfig: { channelId: "UCxyz" },
      pollIntervalMinutes: 360,
      actions: [TRANSCRIBE, REDRIVE],
    };
    expect(listTranscriptPipelineViolations(council([agenda], [], [videos]))).toEqual([missing]);
    expect(() => assertTranscriptPipeline(council([agenda], [], [videos]))).toThrow(new Error(`assertTranscriptPipeline: ${missing}`));
  });

  it("names a transcribing source whose items name no meeting: a minutes feed", () => {

    const transcribingFeed = (watcherName: string, sourceType: SourceType): RegisteredWatcherSeed => ({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName,
      sourceType,
      sourceConfig: {},
      pollIntervalMinutes: 360,
      actions: [TRANSCRIBE, REDRIVE],
    });
    const body = council(
      [TRANSCRIPT_CATEGORY],
      [],
      [transcribingFeed("testville-council-minutes", SourceType.OnbaseObpa)],
    );
    const unkeyed = (watcherName: string, sourceType: string): string =>
      `TRANSCRIPT_SOURCE_UNKEYED: testville.council: watcher "${watcherName}" transcribes, but its source type ` +
      `"${sourceType}" lists neither meetings nor recordings, so no transcript it sent could be filed on a meeting. ` +
      "Fix: declare its key types in LISTING_KEY_TYPES or move its transcription actions to the source that lists the meetings.";
    expect(listTranscriptPipelineViolations(body)).toEqual([
      unkeyed("testville-council-minutes", "onbase_obpa"),
    ]);
  });

  it("keys a Laserfiche source by its own layout, and refuses one whose config names no layout", () => {

    const laserfiche = (laserficheLayout: string): RegisteredWatcherSeed => ({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "testville-council-laserfiche-portal",
      sourceType: SourceType.LaserfichePortalStructural,
      sourceConfig: { laserficheLayout },
      pollIntervalMinutes: 240,
      actions: [TRANSCRIBE, REDRIVE],
    });
    expect(
      ["meeting-folders", "dated-documents"].map((layout) =>
        listTranscriptPipelineViolations(council([TRANSCRIPT_CATEGORY], [], [laserfiche(layout)])),
      ),
    ).toEqual([[], []]);
    expect(() => listTranscriptPipelineViolations(council([TRANSCRIPT_CATEGORY], [], [laserfiche("by-year")]))).toThrow(
      new Error('LASERFICHE_LAYOUT_UNKNOWN: sourceConfig.laserficheLayout is "by-year"; the layouts are "dated-documents" and "meeting-folders"'),
    );
  });

  it("asks nothing of a body that neither ingests meetings nor transcribes", () => {
    const listing = source("testville-council-civicclerk", [{ type: "extract_pdf", config: { source: "minutes", category: "testville.council.minutes" } }]);
    expect(listTranscriptPipelineViolations(council([], [listing]))).toEqual([]);
    const containerOnly: RegisteredBody = {
      jurisdiction: "testville",
      body: "finance",
      notes: "reports",
      ingestionTier: "full",
      categories: [],
    };
    expect(listTranscriptPipelineViolations(containerOnly)).toEqual([]);
  });

  it("treats a schedule-tier body as out of scope, deferring to listIngestionTierViolations", () => {
    const scheduleOnly: RegisteredBody = {
      jurisdiction: "octa",
      body: "board",
      notes: "schedule-tier agency",
      ingestionTier: "schedule",
      categories: [],
      meetingSources: [source("octa-board-civicclerk", [INGEST])],
    };
    expect(listTranscriptPipelineViolations(scheduleOnly)).toEqual([]);
    expect(assertTranscriptPipeline(scheduleOnly)).toBeUndefined();
  });
});
