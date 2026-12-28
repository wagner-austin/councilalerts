import { describe, expect, it } from "vitest";
import { finalizeMeetingDraft } from "../../../../src/parsers/meeting/meeting-draft.js";
import { buildOnBaseMeetingDraft } from "../../../../src/parsers/meeting/onbase-structural/meeting-adapter.js";
import type { OnBaseMeetingRaw } from "../../../../src/parsers/meeting/onbase-structural/pure-helpers.js";

const SAMPLE_RAW: OnBaseMeetingRaw = Object.freeze({
  meetingId: 5109,
  agendaViewUrl: "https://host/OnBaseAgendaOnlineIAC/Meetings/ViewMeeting?id=5109&doctype=1",
  agendaDownloadUrl: "https://host/OnBaseAgendaOnlineIAC/Documents/DownloadFile/IAC_5109_Agenda.pdf?documentType=1&meetingId=5109",
  agendaFilename: "IAC_5109_Agenda.pdf",
  minutesDownloadUrl: null,
  meetingName: "INVESTMENT ADVISORY COMMITTEE REGULAR MEETING",
  meetingTypeName: null,
  meetingDate: "2026-05-06",
});

describe("buildOnBaseMeetingDraft", () => {
  it("projects raw meeting data into a ParsedMeeting via finalizeMeetingDraft", async () => {
    const result = await finalizeMeetingDraft(
      buildOnBaseMeetingDraft(SAMPLE_RAW, "irvine", "investment-advisory-committee", null),
    );
    expect(result.platform).toBe("onbase");
    expect(result.jurisdiction).toBe("irvine");
    expect(result.bodySlug).toBe("investment-advisory-committee");
    expect(result.date).toBe("2026-05-06");
    expect(result.name).toBe("INVESTMENT ADVISORY COMMITTEE REGULAR MEETING");
    expect(result.agendaUrl).toBe("https://host/OnBaseAgendaOnlineIAC/Meetings/ViewMeeting?id=5109&doctype=1");
    expect(result.agendaExtractUrl).toBe("https://host/OnBaseAgendaOnlineIAC/Documents/DownloadFile/IAC_5109_Agenda.pdf?documentType=1&meetingId=5109");
    expect(result.minutesUrl).toBe(null);
    expect(result.videoUrl).toBe(null);
    expect(result.agendaItems).toHaveLength(0);
    expect(result.minutesText).toBe(null);
    expect(result.platformKeys).toEqual([
      { keyType: "onbase_mtg_id", keyValue: "5109" },
    ]);
    expect(result.contentDigest.length).toBeGreaterThan(0);
  });

  it("includes minutes URL when present", async () => {
    const withMinutes: OnBaseMeetingRaw = {
      ...SAMPLE_RAW,
      minutesDownloadUrl: "https://host/Download/Minutes.pdf?documentType=2&meetingId=5109",
    };
    const result = await finalizeMeetingDraft(
      buildOnBaseMeetingDraft(withMinutes, "irvine", "investment-advisory-committee", null),
    );
    expect(result.minutesUrl).toBe("https://host/Download/Minutes.pdf?documentType=2&meetingId=5109");
  });

  it("uses null agendaUrl and empty listed files when no view or download URL is available", async () => {
    const noView: OnBaseMeetingRaw = {
      ...SAMPLE_RAW,
      agendaViewUrl: null,
      agendaDownloadUrl: null,
      agendaFilename: null,
    };
    const draft = buildOnBaseMeetingDraft(noView, "irvine", "investment-advisory-committee", null);
    expect(draft.listedFiles).toEqual({ kind: "read", files: [], omissions: [] });
    const result = await finalizeMeetingDraft(draft);
    expect(result.agendaUrl).toBe(null);
  });

  it("falls back to default Agenda title when agendaFilename is null", () => {
    const noFilename: OnBaseMeetingRaw = {
      ...SAMPLE_RAW,
      agendaFilename: null,
    };
    const draft = buildOnBaseMeetingDraft(noFilename, "irvine", "iac", null);
    expect(draft.listedFiles.kind).toBe("read");
    if (draft.listedFiles.kind === "read") {
      expect(draft.listedFiles.files[0]).toMatchObject({ kind: "raw", file: { title: "Agenda" } });
    }
  });

  it("produces a frozen result", async () => {
    const result = await finalizeMeetingDraft(buildOnBaseMeetingDraft(SAMPLE_RAW, "irvine", "iac", null));
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.platformKeys)).toBe(true);
    expect(Object.isFrozen(result.agendaItems)).toBe(true);
  });

  it("measures a meeting's documents as its resolution read them and flags unread item lists", async () => {
    const item = { number: "1", title: "Approve the minutes", section: null, action: null, description: null, attachments: [] };
    const read = await finalizeMeetingDraft(buildOnBaseMeetingDraft(SAMPLE_RAW, "irvine", "iac", { items: [item], unplaced: [] }));
    const packet = await finalizeMeetingDraft(buildOnBaseMeetingDraft(SAMPLE_RAW, "irvine", "iac", {
      items: [item],
      unplaced: ["12. - Project Prioritization Discussion"],
    }));
    const partly = await finalizeMeetingDraft(buildOnBaseMeetingDraft(SAMPLE_RAW, "irvine", "iac", { items: [item], unplaced: null }));
    const noView = await finalizeMeetingDraft(buildOnBaseMeetingDraft(SAMPLE_RAW, "irvine", "iac", null));
    expect([read.unplacedDocuments, read.agendaItems.length]).toEqual([[], 1]);
    expect(packet.unplacedDocuments).toEqual(["12. - Project Prioritization Discussion"]);
    expect([partly.unplacedDocuments, noView.unplacedDocuments, noView.agendaItems]).toEqual([null, null, []]);
    expect(partly.unservedDocuments).toEqual([`source_document_list_unread: ${String(SAMPLE_RAW.agendaViewUrl)}`]);
    expect(noView.unservedDocuments).toEqual([]);
  });
});
