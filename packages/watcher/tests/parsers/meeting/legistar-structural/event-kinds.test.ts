import { describe, expect, it } from "vitest";
import { MeetingType } from "@councilalerts/civic-sources";
import { NO_PRINTED_AGENDA } from "../../../../src/parsers/agenda-pdf/printed-notice.js";
import type { LegistarEventItem } from "../../../../src/clients/legistar/types.js";
import type { PrintedAgenda } from "../../../../src/parsers/agenda-pdf/printed-notice.js";

import {
  detectCancelled,
  postsOnlyCancellation,
  relistsListedEvent,
} from "../../../../src/parsers/meeting/legistar-structural/event-kinds.js";
import { buildLegistarMeetingDraft } from "../../../../src/parsers/meeting/legistar-structural/project-meeting.js";
import { PLATFORM_POLICY } from "../../../../src/parsers/meeting/meeting-draft.js";
import { event, eventItem } from "./_harness.js";

describe("detectCancelled", () => {
  it("returns false for a regular meeting", () => {
    expect(detectCancelled(event(1, "2025-05-28"))).toBe(false);
  });

  it("detects cancellation via EventComment containing 'cancel'", () => {
    expect(
      detectCancelled(event(2, "2025-05-28", { comment: "Cancelled per board chair" })),
    ).toBe(true);
  });

  it("detects cancellation case-insensitively in comment", () => {
    expect(
      detectCancelled(event(3, "2025-05-28", { comment: "CANCEL — holiday" })),
    ).toBe(true);
  });

  it("detects cancellation via agendaFile filename containing 'Cancellation'", () => {
    expect(
      detectCancelled(
        event(4, "2025-05-28", {
          agendaFile: "https://x/4_Board_Cancellation_WEB.pdf",
        }),
      ),
    ).toBe(true);
  });

  it.each<readonly [string, number, string, string]>([
    ["costamesa", 937, "Closed Session has been Cancelled", "3785"],
    [
      "huntingtonbeach",
      3533,
      "4:00 PM - Study/Closed Session Cancelled\r\n6:00 PM - Regular Meeting and\r\nSpecial Meeting of the Housing Authority",
      "2078",
    ],
    ["huntingtonbeach", 1665, "Study Session- Cancelled", "1614"],
    ["huntingtonbeach", 1682, "Study Session - Cancelled", "1624"],
    ["huntingtonbeach", 2379, "Study Session: Cancelled", "1768"],
    ["ocsd", 1343, "Joint Meeting with OC San Financing Corporation; Financing Corporation meeting cancelled", "843"],
  ])("does not cancel %s event %i, a recorded meeting whose comment %j cancels one of its sessions", (_client, id, comment, media) => {
    expect(detectCancelled(event(id, "2024-06-18", { comment, media }))).toBe(false);
  });

  it("does not cancel a recorded event whose agenda file is named a cancellation", () => {
    expect(
      detectCancelled(event(6, "2025-05-28", { agendaFile: "https://x/6_Board_Cancellation_WEB.pdf", media: "843" })),
    ).toBe(false);
  });

  it.each<readonly [string, number, string]>([
    ["huntingtonbeach", 3966, "MEETING CANCELLED DUE TO LACK OF QUORUM"],
    ["newportbeach", 4656, "SPECIAL CITY COUNCIL MEETING - CANCELLED"],
    ["costamesa", 1078, "Cancelled"],
  ])("cancels %s event %i, which published no recording", (_client, id, comment) => {
    expect(detectCancelled(event(id, "2026-11-03", { comment, media: null }))).toBe(true);
  });

  it("treats null comment + agenda gracefully", () => {
    expect(detectCancelled(event(5, "2025-05-28", { agendaFile: null }))).toBe(
      false,
    );
  });
});

describe("Legistar event meeting-type resolution via MeetingTypeEvidence", () => {
  const typeOf = (comment: string | null, bodyName = "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*"): MeetingType =>
    PLATFORM_POLICY.meetingType(
      buildLegistarMeetingDraft(
        {
          ...event(1457, "2026-10-20", { bodyName, comment }),
          inSiteMinutesFile: null,
          inSitePage: null,
          hostedItems: [],
        },
        [],
        new Map(),
        new Map(),
        "costa-mesa",
        "council",
        NO_PRINTED_AGENDA,
      ).typeEvidence,
    );

  it("types Costa Mesa event 1457 (bare CLOSED SESSION comment) as closed-session and Orange event 1536 (closed + regular) as regular", () => {
    expect(typeOf("CLOSED SESSION", "REGULAR CITY COUNCIL AND HOUSING AUTHORITY*")).toBe(MeetingType.ClosedSession);
    expect(
      typeOf(
        "Joint Meeting with the Orange Industrial Development Authority\r\n\r\n5:00 PM Closed Session\r\n6:00 PM Regular Session",
        "City Council",
      ),
    ).toBe(MeetingType.Regular);
  });

  it("reads the meeting a comment calls, as the councils' clerks write it", () => {
    expect(
      [
        "Special Meeting",
        "City Council\r\nSpecial Meeting",
        "Notice and Call\r\nof a Special Meeting\r\n\r\n4:30 PM Closed Session",
        "Study Session - 5:00 PM / SPECIAL MEETING",
        "Emergency Meeting",
        "Special Closed Session",
        "Adjourned Regular Meeting\r\n5:00 PM Closed Session\r\n6:00 PM Regular Session",
      ].map((c) => typeOf(c)),
    ).toEqual([
      MeetingType.Special,
      MeetingType.Special,
      MeetingType.Special,
      MeetingType.Special,
      MeetingType.Special,
      MeetingType.ClosedSession,
      MeetingType.Adjourned,
    ]);
  });

  it("reads the type a line opening on 'Special' names, or a workshop", () => {
    expect(
      [
        "SPECIAL CITY COUNCIL AND PLANNING COMMISSION JOINT STUDY SESSION",
        "SPECIAL JOINT CLOSED SESSION MEETING",
        "*Note: All agency memberships are reflected in the title \"Council Member\"\r\nSPECIAL STUDY SESSION",
        "SPECIAL CITY COUNCIL MEETING\r\nTIME: 9:00 AM",
        "Special Meeiting",
        "Strategic Planning Retreat/Workshop",
      ].map((c) => typeOf(c)),
    ).toEqual([
      MeetingType.StudySession,
      MeetingType.ClosedSession,
      MeetingType.StudySession,
      MeetingType.Special,
      MeetingType.Special,
      MeetingType.StudySession,
    ]);
  });

  it("keeps regular for other agencies' specials, amended agendas, and timed early sittings", () => {
    expect(
      [
        "Special Meetings of the Housing Authority, Parking Authority and Successor Agency",
        "SPECIAL AMENDED AGENDA\r\nMayor Stephens will be attending the meeting via Zoom Webinar from:\r\n4:00 P.M. Closed Session",
        "STUDY SESSION - 4:00 P.M. (PUBLIC WELCOME)",
        "Closed Session - 6:00 PM Via Teleconference/Web Conference Only",
        "No Study Session / Closed Session 5:00 PM",
        "No Study Session / Closed Session - 4:00 PM / Successor Agency Special",
        "",
        null,
      ].map((c) => typeOf(c)),
    ).toEqual([
      MeetingType.Regular,
      MeetingType.Regular,
      MeetingType.Regular,
      MeetingType.Regular,
      MeetingType.Regular,
      MeetingType.Regular,
      MeetingType.Regular,
      MeetingType.Regular,
    ]);
  });
});

describe("postsOnlyCancellation", () => {

  const notice = { label: "Notice of Cancellation", url: "https://costamesa.legistar.com/View.ashx?M=E1&ID=1203534&GUID=EBA285D5-2373-41BD-B931-B963A3D864F4" };

  it("reads a page whose every meeting file is a cancellation notice, in English or Spanish", () => {
    expect(postsOnlyCancellation({ meetingFiles: [notice], itemFileNumbers: [] })).toBe(true);
    expect(
      postsOnlyCancellation({ meetingFiles: [notice, { label: "Aviso de Cancelación", url: "https://x/E2" }], itemFileNumbers: [] }),
    ).toBe(true);
  });

  it("reads no cancellation from a page with another file, with no file, or not read", () => {
    expect(
      [
        { meetingFiles: [notice, { label: "Presentations", url: "https://x/E2" }], itemFileNumbers: [] },
        { meetingFiles: [], itemFileNumbers: [] },
        null,
      ].map(postsOnlyCancellation),
    ).toEqual([false, false, false]);
  });
});

describe("relistsListedEvent", () => {

  const bare = event(4556, "2026-05-26", { eventTime: "4:00 PM" });
  const regular = event(4433, "2026-05-26", { eventTime: "4:00 PM" });
  const rowsOf = (byEvent: ReadonlyMap<number, readonly LegistarEventItem[]>): { readonly asked: number[]; readonly getEventItems: (id: number) => Promise<readonly LegistarEventItem[]> } => {
    const asked: number[] = [];
    return {
      asked,
      getEventItems: async (id: number): Promise<readonly LegistarEventItem[]> => {
        asked.push(id);
        return byEvent.get(id) ?? [];
      },
    };
  };
  const rows = new Map([[4433, [eventItem(1, { agendaNumber: "1.", title: "CALL TO ORDER" })]]]);

  it("reads a bare print beside an event of its hour that lists rows as a second listing", async () => {
    const client = rowsOf(rows);
    expect(await relistsListedEvent(bare, NO_PRINTED_AGENDA, [regular, bare], client)).toBe(true);
    expect(client.asked).toEqual([4433]);
  });

  it("keeps an event whose print reads an entry or a notice, asking for no other event's rows", async () => {
    const client = rowsOf(rows);
    const entry: PrintedAgenda = { ...NO_PRINTED_AGENDA, items: [{ number: "1.", title: "CALL TO ORDER", section: null, action: null, description: null, attachments: [] }] };
    expect(await relistsListedEvent(bare, entry, [regular, bare], client)).toBe(false);
    expect(await relistsListedEvent(bare, { ...NO_PRINTED_AGENDA, notice: MeetingType.Cancelled }, [regular, bare], client)).toBe(false);
    expect(client.asked).toEqual([]);
  });

  it("keeps a bare event no event of its hour lists rows for", async () => {
    const client = rowsOf(new Map());
    const otherHour = event(4434, "2026-05-26", { eventTime: "6:00 PM" });
    expect(await relistsListedEvent(bare, NO_PRINTED_AGENDA, [regular, otherHour, bare], client)).toBe(false);
    expect(client.asked).toEqual([4433]);
  });
});
