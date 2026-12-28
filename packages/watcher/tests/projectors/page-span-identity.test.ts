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
import { MeetingPlatform } from "@councilalerts/shared";
import type {
  PageSpan,
  ParsedAgendaItem,
  ParsedAttachment,
  ParsedMeeting,
} from "@councilalerts/civic-sources";
import {
  projectAttachmentItems,
} from "../../src/projectors/index.js";

const PACKET_URL: string =
  "https://www.stantonca.gov/AgendaCenter/ViewFile/Agenda/_10132026-1176";

function stantonMeeting(): ParsedMeeting {
  const attachment = (
    title: string,
    attachmentType: AttachmentKind,
    pages: PageSpan | null,
  ): ParsedAttachment =>
    Object.freeze({
      url: PACKET_URL,
      title,
      attachmentType,
      content: null,
      vaultDocId: null,
      pages,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    });
  const item = (number: string, title: string, pages: PageSpan): ParsedAgendaItem =>
    Object.freeze({
      number,
      title,
      section: null,
      action: null,
      description: null,
      attachments: Object.freeze([
        attachment(`${number} - ${title}`, AttachmentKind.StaffReport, pages),
      ]),
    });
  return finalizeParsedMeeting({
    jurisdiction: "stanton",
    bodySlug: "council",
    platform: MeetingPlatform.Revize,
    date: "2026-10-13",
    startTime: null,
    location: null,
    meetingType: MeetingType.Regular,
    name: "City Council",
    agendaUrl: PACKET_URL,
    agendaExtractUrl: PACKET_URL,
    minutesUrl: null,
    videoUrl: null,
    platformKeys: Object.freeze([]),
    agendaItems: Object.freeze([
      Object.freeze({
        number: "1.",
        title: "Meeting Documents",
        section: null,
        action: null,
        description: null,
        attachments: Object.freeze([
          attachment("Agenda packet", AttachmentKind.Document, null),
        ]),
      }),
      item("6B", "Accounts Payable Register", { first: 9, last: 11 }),
      item("6C", "Approval of Minutes", { first: 12, last: 24 }),
    ]),
    minutesText: null,
    unplacedDocuments: null,
    documentAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

describe("attachment identity with a page span", () => {
  it("keys each report url#pages=first-last and carries the span, the packet's own item bare", () => {
    const [packet, report6b, report6c] = projectAttachmentItems([stantonMeeting()]);
    if (packet === undefined || report6b === undefined || report6c === undefined) {
      throw new Error("expected the packet and two reports");
    }
    expect([packet.url, report6b.url, report6c.url]).toEqual([PACKET_URL, PACKET_URL, PACKET_URL]);
    expect(packet.key).toBe(PACKET_URL);
    expect(packet.pages).toBeUndefined();
    expect(report6b.key).toBe(`${PACKET_URL}#pages=9-11`);
    expect(report6b.pages).toEqual({ first: 9, last: 11 });
    expect(report6c.key).toBe(`${PACKET_URL}#pages=12-24`);
    expect(report6c.pages).toEqual({ first: 12, last: 24 });

    expect([packet.dedupKey, report6b.dedupKey, report6c.dedupKey]).toEqual([undefined, undefined, undefined]);
    expect(report6b.metadata).toMatchObject({ agendaItemNumber: "6B", attachmentType: "staff_report" });
  });

  it("presents a report whose pages moved as a new item at an unchanged URL", () => {
    const [, before] = projectAttachmentItems([stantonMeeting()]);
    const moved = finalizeParsedMeeting({
      ...stantonMeeting(),
      agendaItems: stantonMeeting().agendaItems.map((item, index) =>
        index === 1
          ? Object.freeze({
            ...item,
            attachments: item.attachments.map((a) => Object.freeze({ ...a, pages: { first: 10, last: 12 } })),
          })
          : item,
      ),
    });
    const [, after] = projectAttachmentItems([moved]);
    if (before === undefined || after === undefined) {
      throw new Error("expected the 6B report in both readings");
    }
    expect(after.url).toBe(before.url);
    expect(after.key).not.toBe(before.key);
    expect(after.key).toBe(`${PACKET_URL}#pages=10-12`);
  });
});
