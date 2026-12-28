import { afterEach, describe, expect, it } from "vitest";
import { AttachmentKind, MeetingType, OPEN_DOWNLOAD_ACCESS, summarizeSourceObservation } from "@councilalerts/civic-sources";
import { createDefaultLogIOHooks, MeetingPlatform, PlatformKeyType, requireRecord, requireString, setLogIOHooks } from "@councilalerts/shared";
import type { ParsedMeeting } from "@councilalerts/civic-sources";
import { buildPlatformParser, PLATFORM_RESOLVE_CONCURRENCY } from "../../../src/parsers/meeting/platform-runner.js";
import { PlatformOmissionReason } from "../../../src/parsers/meeting/platform-adapter.js";
import { finalizeMeetingDraft } from "../../../src/parsers/meeting/meeting-draft.js";
import type { MeetingDraft, PlatformAdapter, PlatformReading, PlatformResolution } from "../../../src/parsers/meeting/platform-adapter.js";
import { buildParserContext } from "../../_test-hooks.js";

interface Entry { readonly id: string; readonly date: string; readonly changed: boolean }
const entry = (id: string, date = "2026-01-01", changed = false): Entry => ({ id, date, changed });

function draft(row: Entry): MeetingDraft {
  return {
    meeting: {
      jurisdiction: "sample-city", bodySlug: "council", platform: MeetingPlatform.Revize,
      date: row.date, startTime: null, location: null, name: `Regular meeting ${row.id}`,
      agendaUrl: null, agendaExtractUrl: null, minutesUrl: null, videoUrl: null,
      platformKeys: [{ keyType: PlatformKeyType.RevizeRecordId, keyValue: row.id }],
      agendaItems: [], minutesText: null, unplacedDocuments: [], unservedDocuments: [],
      itemsDeferTo: null, distinctFrom: [], documentAccess: OPEN_DOWNLOAD_ACCESS,
      videoPassword: "", scheduled: false, scheduledLinks: null,
    },
    typeEvidence: {
      name: `Regular meeting ${row.id}`, declared: null, cancelled: false, printedNotice: null,
      comment: null, fileSuffix: null, bodyLabel: null, bodyName: null,
    },
    listedFiles: { kind: "read", files: [], omissions: [] }, afterFinalize: null,
  };
}

function adapter(
  rows: readonly Entry[],
  read: (row: Entry) => Promise<PlatformReading>,
  extra: Partial<PlatformResolution<Entry>> = {},
): PlatformAdapter<Entry> {
  return {
    open: async () => ({
      jurisdiction: "sample-city", bodySlug: "council", entries: rows,
      observation: summarizeSourceObservation(rows, (row) => row.date, null),
      dateOf: (row) => row.date, membersOf: (row) => [`revize_record_id:${row.id}`],
      reread: (row) => row.changed,
      prepare: async (selection) => ({
        entries: selection.unseen, read, after: null, finish: null, supplemental: [], ...extra,
      }),
    }),
  };
}

afterEach(() => setLogIOHooks(createDefaultLogIOHooks()));

describe("shared platform runner", () => {
  it("observes the whole list but reads neither a settled key nor a pre-floor row", async () => {
    const read: string[] = [];
    const observed: number[] = [];
    const parse = buildPlatformParser(adapter([
      entry("settled"), entry("old", "2019-12-31"), entry("changed", "2026-01-01", true), entry("new"),
    ], async (row) => { read.push(row.id); return draft(row); }));
    const result = await parse({}, buildParserContext({
      archiveFloorDate: "2020-01-01",
      getKnownPlatformKeys: async (_city, _body, observation) => {
        observed.push(observation.count);
        return new Set(["revize_record_id:settled", "revize_record_id:changed"]);
      },
    }));
    expect(observed).toEqual([4]);
    expect(read).toEqual(["changed", "new"]);
    expect(result.map((meeting) => meeting.name)).toEqual(["Regular meeting changed", "Regular meeting new"]);
  });

  it("keeps order under bounded concurrent reads and reports progress", async () => {
    const logs: string[] = [];
    setLogIOHooks({ ...createDefaultLogIOHooks(), writeStderr: (line) => { logs.push(line); } });
    const rows = Array.from({ length: 205 }, (_, index) => entry(String(index)));
    let active = 0;
    let peak = 0;
    const result = await buildPlatformParser(adapter(rows, async (row) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, row.id === "0" ? 15 : 1));
      active--;
      return draft(row);
    }))({}, buildParserContext());
    expect(peak).toBe(PLATFORM_RESOLVE_CONCURRENCY);
    expect(result.map((meeting) => meeting.platformKeys[0]?.keyValue)).toEqual(rows.map((row) => row.id));
    expect(logs.filter((line) => line.includes("meetings resolved")).map((line) => requireString(requireRecord(JSON.parse(line), "log entry")["msg"], "log message"))).toEqual([
      "info [platform-runner] sample-city/council: 100/205 meetings resolved",
      "info [platform-runner] sample-city/council: 200/205 meetings resolved",
    ]);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it("reads nothing for an empty list, and a read failure fails the whole poll", async () => {
    const logs: string[] = [];
    setLogIOHooks({ ...createDefaultLogIOHooks(), writeStderr: (line) => { logs.push(line); } });
    let called = false;
    expect(await buildPlatformParser(adapter([], async (row) => { called = true; return draft(row); }))({}, buildParserContext())).toEqual([]);
    expect(called).toBe(false);
    expect(logs).toEqual([]);
    await expect(buildPlatformParser(adapter([entry("bad")], async () => { throw new Error("source returned 503"); }))({}, buildParserContext())).rejects.toThrow("source returned 503");
  });

  it("classifies every raw file, preserves its download address and keeps shared-reader page evidence", async () => {
    const raw = draft(entry("files"));
    const parse = buildPlatformParser(adapter([entry("files")], async () => ({
      ...raw,
      listedFiles: { kind: "read", omissions: [], files: [
        { kind: "raw", file: { title: "Budget", url: "https://example.invalid/file.pdf?t=1", classificationUrl: "/file.pdf", pages: null, downloadAccess: OPEN_DOWNLOAD_ACCESS } },
        { kind: "raw", file: { title: "Slides", url: "https://example.invalid/deck.pptx?t=1", classificationUrl: "/deck.pptx", pages: { first: 2, last: 3 }, downloadAccess: OPEN_DOWNLOAD_ACCESS } },
      ] },
      afterFinalize: async (meeting): Promise<ParsedMeeting> => ({ ...meeting, location: "Published room" }),
    })));
    const [meeting] = await parse({}, buildParserContext());
    expect(meeting?.meetingType).toBe(MeetingType.Regular);
    expect(meeting?.location).toBe("Published room");
    expect(meeting?.agendaItems.flatMap((item) => item.attachments)).toEqual([
      { url: "https://example.invalid/file.pdf?t=1", title: "Budget", attachmentType: AttachmentKind.Other, pages: null, content: null, vaultDocId: null, downloadAccess: OPEN_DOWNLOAD_ACCESS },
      { url: "https://example.invalid/deck.pptx?t=1", title: "Slides", attachmentType: AttachmentKind.Presentation, pages: { first: 2, last: 3 }, content: null, vaultDocId: null, downloadAccess: OPEN_DOWNLOAD_ACCESS },
    ]);
  });

  it("runs a dependent batch then finishes the complete list once, without changing its identities", async () => {
    let finished: readonly ParsedMeeting[] = [];
    const supplemental = await finalizeMeetingDraft(draft(entry("supplemental")));
    const parse = buildPlatformParser(adapter([entry("first")], async (row) => draft(row), {
      supplemental: [supplemental],
      after: async (meetings) => {
        expect(meetings.map((meeting) => meeting.name)).toEqual(["Regular meeting first"]);
        return { entries: [entry("second")], read: async (row): Promise<MeetingDraft> => draft(row) };
      },
      finish: async (meetings) => {
        finished = meetings;
        return meetings.map((meeting) => ({ ...meeting, minutesUrl: "https://example.invalid/minutes.pdf" }));
      },
    }));
    const result = await parse({}, buildParserContext());
    expect(finished.map((meeting) => meeting.name)).toEqual(["Regular meeting first", "Regular meeting second", "Regular meeting supplemental"]);
    expect(result.map((meeting) => meeting.minutesUrl)).toEqual(["https://example.invalid/minutes.pdf", "https://example.invalid/minutes.pdf", "https://example.invalid/minutes.pdf"]);
    await expect(buildPlatformParser(adapter([entry("kept")], async (row) => draft(row), {
      finish: async () => [],
    }))({}, buildParserContext())).rejects.toThrow("PLATFORM_FINISH_CHANGED_MEETING_KEYS");
    await expect(buildPlatformParser(adapter([entry("kept")], async (row) => draft(row), {
      supplemental: [supplemental],
      finish: async (meetings) => meetings.filter((meeting) => meeting.name !== supplemental.name),
    }))({}, buildParserContext())).rejects.toThrow("PLATFORM_FINISH_CHANGED_MEETING_KEYS");
  });

  it("names an omitted listing without changing the original source count", async () => {
    const logs: string[] = [];
    setLogIOHooks({ ...createDefaultLogIOHooks(), writeStderr: (line) => { logs.push(line); } });
    const omission = { name: "Repeated listing", date: "2026-01-01", keys: [{ keyType: PlatformKeyType.RevizeRecordId, keyValue: "repeat" }], reason: PlatformOmissionReason.DuplicateListing };
    const observed: number[] = [];
    expect(await buildPlatformParser(adapter([entry("repeat")], async () => omission))({}, buildParserContext({
      getKnownPlatformKeys: async (_city, _body, observation) => { observed.push(observation.count); return new Set(); },
    }))).toEqual([]);
    expect(observed).toEqual([1]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("duplicate_listing");
    expect(logs[0]).toContain("Repeated listing");
  });
});
