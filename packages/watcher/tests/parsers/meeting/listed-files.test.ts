import { afterEach, describe, expect, it } from "vitest";
import {
  AttachmentKind,
  MeetingType,
  OPEN_DOWNLOAD_ACCESS,
  finalizeParsedMeeting,
  type ParsedAttachment,
  type ParsedMeeting,
} from "@councilalerts/civic-sources";
import {
  MeetingPlatform,
  PlatformKeyType,
  createDefaultLogIOHooks,
  setLogIOHooks,
} from "@councilalerts/shared";
import { completeListedFiles } from "../../../src/parsers/meeting/listed-files.js";
import { PLATFORM_POLICY } from "../../../src/parsers/meeting/meeting-draft.js";
import { projectAttachmentItems, projectAgendaItems, projectMinutesItems } from "../../../src/projectors/extract-pdf.js";

function buildMeeting(overrides: Partial<ParsedMeeting> = {}): ParsedMeeting {
  return finalizeParsedMeeting({
    jurisdiction: "irvine",
    bodySlug: "test-council",
    platform: MeetingPlatform.Granicus,
    date: "2026-05-12",
    startTime: null,
    location: null,
    meetingType: MeetingType.Regular,
    name: "Regular Meeting",
    agendaUrl: "https://x/agenda",
    agendaExtractUrl: null,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: Object.freeze([
      Object.freeze({ keyType: PlatformKeyType.GranicusEventId, keyValue: "9001" }),
    ]),
    agendaItems: Object.freeze([]),
    minutesText: null,
    unplacedDocuments: null,
    documentAccess: OPEN_DOWNLOAD_ACCESS,
    ...overrides,
  });
}

const file = (title: string, pages: ParsedAttachment["pages"] = null): ParsedAttachment => ({
  title, url: "https://sample.invalid/packet.pdf", pages, attachmentType: AttachmentKind.StaffReport,
  content: null, vaultDocId: null, downloadAccess: OPEN_DOWNLOAD_ACCESS,
});
afterEach(() => setLogIOHooks(createDefaultLogIOHooks()));

describe("listed-file completeness", () => {
  it("adds a missing span and whole file without duplicating a held span or repeated listing", () => {
    const held = file("Report A", { first: 1, last: 2 });
    const missing = file("Report B", { first: 3, last: 4 });
    const whole = file("Whole packet");
    const before = buildMeeting({
      agendaItems: [{ number: "1", title: "Report", section: null, action: null, description: null, attachments: [held] }],
    });
    const after = completeListedFiles(before, {
      kind: "read", omissions: [], files: [held, missing, whole, missing].map((attachment) => ({ kind: "parsed", file: attachment })),
    }, PLATFORM_POLICY);
    expect(projectAttachmentItems([after]).map((item) => [item.key, item.title])).toEqual([
      ["https://sample.invalid/packet.pdf#pages=1-2", "Report A"],
      ["https://sample.invalid/packet.pdf#pages=3-4", "Report B"],
      ["https://sample.invalid/packet.pdf", "Whole packet"],
    ]);
    expect(after.agendaItems[1]?.attachments[0]).toBe(missing);
    expect(after.contentDigest).not.toBe(before.contentDigest);
  });

  it("counts agenda and minutes aliases as already on their own extraction paths", () => {
    const agenda = file("Agenda");
    const minutes = { ...file("Minutes"), url: "https://sample.invalid/minutes.pdf" };
    const meeting = buildMeeting({ agendaExtractUrl: agenda.url, minutesUrl: minutes.url });
    const after = completeListedFiles(meeting, {
      kind: "read", omissions: [], files: [agenda, minutes].map((attachment) => ({ kind: "parsed", file: attachment })),
    }, PLATFORM_POLICY);
    expect(after).toBe(meeting);
    expect([...projectAgendaItems([after]), ...projectMinutesItems([after])].map((item) => item.url)).toEqual([agenda.url, minutes.url]);
    expect(projectAttachmentItems([after])).toEqual([]);
  });

  it("names foreign files in the log without adding them to this meeting", () => {
    const logs: string[] = [];
    setLogIOHooks({ ...createDefaultLogIOHooks(), writeStderr: (line) => { logs.push(line); } });
    const meeting = buildMeeting();
    expect(completeListedFiles(meeting, {
      kind: "read", files: [], omissions: [{ title: "Another council's report", url: "https://sample.invalid/foreign.pdf", reason: "different_meeting" }],
    }, PLATFORM_POLICY)).toBe(meeting);
    expect(logs[0]).toContain("different_meeting");
    expect(logs[0]).toContain("Another council's report");
    expect(logs[0]).toContain("https://sample.invalid/foreign.pdf");
    expect(logs[1]).toContain("examined");
  });

  it.each(["https://sample.invalid/agenda", null])("makes an unread expected list visible through source_unserved: %s", (sourceUrl) => {
    const logs: string[] = [];
    setLogIOHooks({ ...createDefaultLogIOHooks(), writeStderr: (line) => { logs.push(line); } });
    const meeting = buildMeeting({ unservedDocuments: ["Prior named fault"] });
    expect(completeListedFiles(meeting, { kind: "failed", sourceUrl, reason: "source_document_list_unread" }, PLATFORM_POLICY).unservedDocuments)
      .toEqual(["Prior named fault", `source_document_list_unread: ${sourceUrl ?? "Regular Meeting"}`]);
    expect(logs[0]).toContain("file inventory fault");
  });
});
