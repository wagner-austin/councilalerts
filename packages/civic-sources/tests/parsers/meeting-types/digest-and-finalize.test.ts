import {
  describe,
  expect,
  it,
} from "vitest";
import { AttachmentKind } from "../../../src/parsers/meeting-types/attachment-kind.js";
import {
  computeMeetingContentDigest,
  finalizeParsedMeeting,
} from "../../../src/parsers/meeting-types/digest.js";
import { MeetingPlatform } from "@councilalerts/shared";
import { MeetingType } from "../../../src/parsers/meeting/meeting-type.js";
import { PlatformKeyType } from "@councilalerts/shared";
import type { ParsedAgendaItem } from "../../../src/parsers/meeting-types/agenda-item.js";
import type { ParsedAttachment } from "../../../src/parsers/meeting-types/attachment.js";
import type { ParsedMeeting } from "../../../src/parsers/meeting-types/meeting.js";
import {
  OPEN_DOWNLOAD_ACCESS,
} from "../../../src/parsers/download-access.js";
import {
  FIXTURE_MEETING_FULL,
} from "./_harness.js";

describe("computeMeetingContentDigest", () => {
  it("produces a 64-character lowercase hex digest", () => {
    const digest = computeMeetingContentDigest(FIXTURE_MEETING_FULL.agendaItems, null, []);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is deterministic across repeated calls (empty + populated)", () => {

    expect(computeMeetingContentDigest([], null, [])).toBe(
      computeMeetingContentDigest([], null, []),
    );
    expect(
      computeMeetingContentDigest(FIXTURE_MEETING_FULL.agendaItems, null, []),
    ).toBe(computeMeetingContentDigest(FIXTURE_MEETING_FULL.agendaItems, null, []));
  });

  it("keeps a meeting's digest when it places every listed document or measures none", () => {

    const items = FIXTURE_MEETING_FULL.agendaItems;
    expect(computeMeetingContentDigest(items, [], [])).toBe(computeMeetingContentDigest(items, null, []));
    expect(computeMeetingContentDigest([], null, [])).toBe(
      "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
    );
  });

  it("differs when the source lists a document no item holds, and by which", () => {
    const items = FIXTURE_MEETING_FULL.agendaItems;
    const memo = computeMeetingContentDigest(items, ["7.0 - Consent Calendar Summary"], []);
    expect(memo).not.toBe(computeMeetingContentDigest(items, null, []));
    expect(memo).not.toBe(computeMeetingContentDigest(items, ["Written Comments"], []));
    expect(memo).toBe(computeMeetingContentDigest(items, ["7.0 - Consent Calendar Summary"], []));
  });

  it("differs when the source lists a row it serves no file for, and moves when a title changes list", () => {

    const items = FIXTURE_MEETING_FULL.agendaItems;
    const title = "Attachment No. 3 Agreement Exhibits";
    const unserved = computeMeetingContentDigest(items, [], [title]);
    expect(unserved).not.toBe(computeMeetingContentDigest(items, [], []));
    expect(unserved).not.toBe(computeMeetingContentDigest(items, [title], []));
    expect(unserved).not.toBe(computeMeetingContentDigest(items, [], ["Attachment No. 4"]));
    expect(unserved).toBe(computeMeetingContentDigest(items, null, [title]));
    expect(computeMeetingContentDigest(items, ["Memo"], [title])).not.toBe(
      computeMeetingContentDigest(items, ["Memo"], []),
    );
  });

  it("differs when an attachment URL changes (the Granicus mid-cycle-swap signal)", () => {

    const originalAttachment: ParsedAttachment = {
      url: "https://irvine.granicus.com/MetaViewer.php?meta_id=186660",
      title: "First Amendment to Lease Agreement",
      attachmentType: AttachmentKind.StaffReport,
      content: null,
      vaultDocId: null,
      pages: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    };
    const swappedAttachment: ParsedAttachment = {
      ...originalAttachment,
      url: "https://irvine.granicus.com/MetaViewer.php?meta_id=186679",
    };
    const baseItem: ParsedAgendaItem = {
      number: "2.4",
      title: "Child Resource Center Lease",
      section: "CONSENT CALENDAR",
      action: "Approve",
      description: null,
      attachments: [originalAttachment],
    };
    const swappedItem: ParsedAgendaItem = {
      ...baseItem,
      attachments: [swappedAttachment],
    };
    const beforeDigest = computeMeetingContentDigest([baseItem], null, []);
    const afterDigest = computeMeetingContentDigest([swappedItem], null, []);
    expect(beforeDigest).not.toBe(afterDigest);
  });

  it("ignores vaultDocId and content (post-ingest fields)", () => {

    const baseAttachment: ParsedAttachment = {
      url: "https://example.com/doc.pdf",
      title: "Staff Report",
      attachmentType: AttachmentKind.StaffReport,
      content: null,
      vaultDocId: null,
      pages: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    };
    const enrichedAttachment: ParsedAttachment = {
      ...baseAttachment,
      content: "fully extracted text",
      vaultDocId: "00000000-0000-0000-0000-000000000001",
    };
    const baseItem: ParsedAgendaItem = {
      number: "1.1",
      title: "Item",
      section: null,
      action: null,
      description: null,
      attachments: [baseAttachment],
    };
    const enrichedItem: ParsedAgendaItem = {
      ...baseItem,
      attachments: [enrichedAttachment],
    };
    expect(computeMeetingContentDigest([baseItem], null, [])).toBe(
      computeMeetingContentDigest([enrichedItem], null, []),
    );
  });

  it("differs when the page span of an attachment at one URL changes (two reports in one packet)", () => {

    const whole: ParsedAttachment = {
      url: "https://www.stantonca.gov/packet.pdf",
      title: "6B - Accounts Payable Register",
      attachmentType: AttachmentKind.StaffReport,
      content: null,
      vaultDocId: null,
      pages: null,
      downloadAccess: OPEN_DOWNLOAD_ACCESS,
    };
    const item = (attachment: ParsedAttachment): ParsedAgendaItem => ({
      number: "6B.",
      title: "APPROVAL OF WARRANTS",
      section: "6. CONSENT CALENDAR",
      action: null,
      description: null,
      attachments: [attachment],
    });
    const spanned = computeMeetingContentDigest([item({ ...whole, pages: { first: 9, last: 11 } })], null, []);
    expect(spanned).not.toBe(computeMeetingContentDigest([item(whole)], null, []));
    expect(spanned).not.toBe(computeMeetingContentDigest([item({ ...whole, pages: { first: 9, last: 12 } })], null, []));
    expect(spanned).toBe(computeMeetingContentDigest([item({ ...whole, pages: { first: 9, last: 11 } })], null, []));
  });

  it("is order-sensitive (item order, attachment order)", () => {

    const itemA: ParsedAgendaItem = {
      number: "1.1",
      title: "A",
      section: null,
      action: null,
      description: null,
      attachments: [],
    };
    const itemB: ParsedAgendaItem = {
      number: "1.2",
      title: "B",
      section: null,
      action: null,
      description: null,
      attachments: [],
    };
    expect(computeMeetingContentDigest([itemA, itemB], null, [])).not.toBe(
      computeMeetingContentDigest([itemB, itemA], null, []),
    );
  });

  it("differs when section / action / description change", () => {

    const base: ParsedAgendaItem = {
      number: "1.1",
      title: "Item",
      section: "Original",
      action: null,
      description: null,
      attachments: [],
    };
    const sectionChanged: ParsedAgendaItem = { ...base, section: "Edited" };
    const actionChanged: ParsedAgendaItem = { ...base, action: "Adopt" };
    const descriptionChanged: ParsedAgendaItem = {
      ...base,
      description: "Long-form description",
    };
    const baseDigest = computeMeetingContentDigest([base], null, []);
    expect(computeMeetingContentDigest([sectionChanged], null, [])).not.toBe(baseDigest);
    expect(computeMeetingContentDigest([actionChanged], null, [])).not.toBe(baseDigest);
    expect(computeMeetingContentDigest([descriptionChanged], null, [])).not.toBe(baseDigest);
  });
});

describe("finalizeParsedMeeting", () => {
  it("populates contentDigest matching computeMeetingContentDigest(items)", () => {
    const finalized = finalizeParsedMeeting({
      jurisdiction: "irvine",
      bodySlug: "council",
      platform: MeetingPlatform.Granicus,
      date: "2026-06-09",
      startTime: "16:00",
      location: "Council Chambers",
      meetingType: MeetingType.Regular,
      name: "City Council Regular Meeting",
      agendaUrl: null,
      agendaExtractUrl: null,
      minutesUrl: null,
      videoUrl: null,
      platformKeys: [
        { keyType: PlatformKeyType.GranicusEventId, keyValue: "2848" },
      ],
      agendaItems: FIXTURE_MEETING_FULL.agendaItems,
      minutesText: null,
      unplacedDocuments: null,
      documentAccess: OPEN_DOWNLOAD_ACCESS,
    });
    expect(finalized.contentDigest).toBe(
      computeMeetingContentDigest(FIXTURE_MEETING_FULL.agendaItems, null, []),
    );
  });

  it("returns a frozen object", () => {
    const finalized = finalizeParsedMeeting({
      jurisdiction: "irvine",
      bodySlug: "council",
      platform: MeetingPlatform.Granicus,
      date: "2026-06-09",
      startTime: "16:00",
      location: "Council Chambers",
      meetingType: MeetingType.Regular,
      name: "City Council Regular Meeting",
      agendaUrl: null,
      agendaExtractUrl: null,
      minutesUrl: null,
      videoUrl: null,
      platformKeys: [
        { keyType: PlatformKeyType.GranicusEventId, keyValue: "2848" },
      ],
      agendaItems: [],
      minutesText: null,
      unplacedDocuments: null,
      documentAccess: OPEN_DOWNLOAD_ACCESS,
    });
    expect(Object.isFrozen(finalized)).toBe(true);
  });

  it("carries the keys of the date's other listed meetings, none when the parse names none", () => {
    const sibling = { keyType: PlatformKeyType.GranicusClipId, keyValue: "427" };
    const partial = {
      jurisdiction: "placentia",
      bodySlug: "council",
      platform: MeetingPlatform.LaserfichePortal,
      date: "2020-12-01",
      startTime: null,
      location: null,
      meetingType: MeetingType.Special,
      name: "12.01.2020 CC MINUTES SPECIAL",
      agendaUrl: null,
      agendaExtractUrl: null,
      minutesUrl: null,
      videoUrl: null,
      platformKeys: [{ keyType: PlatformKeyType.LaserfichePortalMeeting, keyValue: "2020-12-01 special" }],
      agendaItems: [],
      minutesText: null,
      unplacedDocuments: null,
      documentAccess: OPEN_DOWNLOAD_ACCESS,
    };
    expect([finalizeParsedMeeting({ ...partial, distinctFrom: [sibling] }), finalizeParsedMeeting(partial)].map(
      (meeting) => meeting.distinctFrom,
    )).toEqual([[sibling], []]);
  });

  it("carries the rows the source serves no file for, none when the parse names none, and digests them", () => {
    const partial = {
      jurisdiction: "gardengrove",
      bodySlug: "council",
      platform: MeetingPlatform.ProvoxIcompass,
      date: "2024-03-26",
      startTime: null,
      location: null,
      meetingType: MeetingType.Regular,
      name: "City Council",
      agendaUrl: null,
      agendaExtractUrl: null,
      minutesUrl: null,
      videoUrl: null,
      platformKeys: [{ keyType: PlatformKeyType.ProvoxMeetingId, keyValue: "169" }],
      agendaItems: [],
      minutesText: null,
      unplacedDocuments: [],
      documentAccess: OPEN_DOWNLOAD_ACCESS,
    };
    const unserved = ["Attachment No. 3 Agreement Exhibits"];
    const withRow = finalizeParsedMeeting({ ...partial, unservedDocuments: unserved });
    const without = finalizeParsedMeeting(partial);
    expect([withRow.unservedDocuments, without.unservedDocuments]).toEqual([unserved, []]);
    expect(withRow.contentDigest).toBe(computeMeetingContentDigest([], [], unserved));
    expect(without.contentDigest).toBe(computeMeetingContentDigest([], [], []));
  });

  function _cleanPartial(): Omit<
    ParsedMeeting,
    | "contentDigest"
    | "videoPassword"
    | "itemsDeferTo"
    | "distinctFrom"
    | "unservedDocuments"
    | "scheduled"
    | "scheduledLinks"
  > {
    return {
      jurisdiction: "irvine",
      bodySlug: "aquatics-advisory-committee",
      platform: MeetingPlatform.Onbase,
      date: "2026-04-27",
      startTime: null,
      location: null,
      meetingType: MeetingType.Regular,
      name: "IRVINE AQUATICS ADVISORY COMMITTEE SPECIAL MEETING",
      agendaUrl:
        "https://records.cityofirvine.org/OnBaseAgendaOnlineAAC/Meetings/ViewMeeting?id=5202&doctype=1",
      agendaExtractUrl:
        "https://records.cityofirvine.org/OnBaseAgendaOnlineAAC/Documents/DownloadFile/AGENDA.pdf?documentType=1&meetingId=5202",
      minutesUrl:
        "https://records.cityofirvine.org/OnBaseAgendaOnlineAAC/Documents/DownloadFile/MINUTES.pdf?documentType=2&meetingId=5202",
      videoUrl: "https://example-videos.invalid/watch?v=1&t=2",
      platformKeys: [{ keyType: PlatformKeyType.OnbaseMtgId, keyValue: "5202" }],
      agendaItems: [
        {
          number: "1",
          title: "MINUTES APPROVAL",
          section: null,
          action: null,
          description: null,
          attachments: [
            {
              url: "https://records.cityofirvine.org/OnBaseAgendaOnlineAAC/Documents/DownloadFile/ITEM%201.pdf?documentType=1&meetingId=5202&itemId=141386&isAttachment=True",
              title: "ITEM 1 MINUTES",
              attachmentType: AttachmentKind.Document,
              content: null,
              vaultDocId: null,
              pages: null,
              downloadAccess: OPEN_DOWNLOAD_ACCESS,
            },
          ],
        },
      ],
      minutesText: null,
      unplacedDocuments: null,
      documentAccess: OPEN_DOWNLOAD_ACCESS,
    };
  }

  it("accepts clean multi-param URLs on every URL field (plain & separators)", () => {
    const finalized = finalizeParsedMeeting(_cleanPartial());
    expect(finalized.agendaItems[0]?.attachments[0]?.url).toBe(
      "https://records.cityofirvine.org/OnBaseAgendaOnlineAAC/Documents/DownloadFile/ITEM%201.pdf?documentType=1&meetingId=5202&itemId=141386&isAttachment=True",
    );
  });

  it("throws on HTML-entity residue in agendaUrl", () => {
    const partial = {
      ..._cleanPartial(),
      agendaUrl:
        "https://records.cityofirvine.org/x/Meetings/ViewMeeting?id=5202&amp;doctype=1",
    };
    expect(() => finalizeParsedMeeting(partial)).toThrow(
      /agendaUrl contains HTML-entity residue/,
    );
  });

  it("throws on HTML-entity residue in agendaExtractUrl", () => {
    const partial = {
      ..._cleanPartial(),
      agendaExtractUrl:
        "https://records.cityofirvine.org/x/Documents/DownloadFile/A.pdf?documentType=1&amp;meetingId=5202",
    };
    expect(() => finalizeParsedMeeting(partial)).toThrow(
      /agendaExtractUrl contains HTML-entity residue/,
    );
  });

  it("throws on HTML-entity residue in minutesUrl", () => {
    const partial = {
      ..._cleanPartial(),
      minutesUrl:
        "https://records.cityofirvine.org/x/Documents/DownloadFile/M.pdf?documentType=2&amp;meetingId=5202",
    };
    expect(() => finalizeParsedMeeting(partial)).toThrow(
      /minutesUrl contains HTML-entity residue/,
    );
  });

  it("throws on HTML-entity residue in videoUrl", () => {
    const partial = {
      ..._cleanPartial(),
      videoUrl: "https://example-videos.invalid/watch?v=1&amp;t=2",
    };
    expect(() => finalizeParsedMeeting(partial)).toThrow(
      /videoUrl contains HTML-entity residue/,
    );
  });

  it("throws on HTML-entity residue in a per-item attachment URL, naming the item + attachment", () => {
    const clean = _cleanPartial();
    const cleanItem = clean.agendaItems[0];
    if (cleanItem === undefined) {
      throw new Error("fixture must carry one agenda item");
    }
    const cleanAttachment = cleanItem.attachments[0];
    if (cleanAttachment === undefined) {
      throw new Error("fixture must carry one attachment");
    }
    const partial = {
      ...clean,
      agendaItems: [
        {
          ...cleanItem,
          attachments: [
            {
              ...cleanAttachment,
              url: "https://records.cityofirvine.org/OnBaseAgendaOnlineAAC/Documents/DownloadFile/ITEM%201.pdf?documentType=1&amp;meetingId=5202&amp;isAttachment=True",
            },
          ],
        },
      ],
    };
    expect(() => finalizeParsedMeeting(partial)).toThrow(
      /agendaItems\[number=1\]\.attachments\[title=ITEM 1 MINUTES\]\.url contains HTML-entity residue/,
    );
  });

  it("refuses a blank or whitespace URL on every URL field, naming the field", () => {
    const clean = _cleanPartial();
    const item = clean.agendaItems[0];
    const attachment = item?.attachments[0];
    if (item === undefined || attachment === undefined) {
      throw new Error("fixture must carry one agenda item holding one attachment");
    }
    const cases = [
      [{ ...clean, agendaUrl: "" }, 'agendaUrl is ""'],
      [{ ...clean, agendaExtractUrl: " " }, 'agendaExtractUrl is " "'],
      [{ ...clean, minutesUrl: "\t" }, 'minutesUrl is "\\t"'],
      [{ ...clean, videoUrl: "" }, 'videoUrl is ""'],
      [
        { ...clean, agendaItems: [{ ...item, attachments: [{ ...attachment, url: "  " }] }] },
        'agendaItems[number=1].attachments[title=ITEM 1 MINUTES].url is "  "',
      ],
    ] as const;
    for (const [partial, named] of cases) {
      expect(() => finalizeParsedMeeting(partial)).toThrow(
        `MEETING_URL_BLANK: finalizeParsedMeeting: ${named}, a link the platform did not serve; ` +
          "read a blank served link as null in the client's decoder (servedLink).",
      );
    }
  });

  it("keeps a null URL as no link, on every nullable URL field", () => {
    const finalized = finalizeParsedMeeting({
      ..._cleanPartial(),
      agendaUrl: null,
      agendaExtractUrl: null,
      minutesUrl: null,
      videoUrl: null,
    });
    expect([finalized.agendaUrl, finalized.agendaExtractUrl, finalized.minutesUrl, finalized.videoUrl]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("refuses malformed startTime or blank location at the assembly chokepoint", () => {
    expect(() =>
      finalizeParsedMeeting({ ..._cleanPartial(), startTime: "5:30 PM" }),
    ).toThrow(/finalizeParsedMeeting: startTime must be a 24-hour HH:MM time/);
    expect(() =>
      finalizeParsedMeeting({ ..._cleanPartial(), location: "   " }),
    ).toThrow(/finalizeParsedMeeting: location must be null or non-blank text/);
  });

  it("defaults scheduled to false and scheduledLinks to null and enforces every scheduled placeholder invariant", () => {
    const held = finalizeParsedMeeting(_cleanPartial());
    expect(held.scheduled).toBe(false);
    expect(held.scheduledLinks).toBeNull();

    expect(() =>
      finalizeParsedMeeting({
        ..._cleanPartial(),
        scheduled: false,
        scheduledLinks: {
          agendaUrl: "https://example.invalid/agenda.pdf",
          videoUrl: null,
        },
      }),
    ).toThrow(/scheduledLinks must be null when scheduled is false/);

    const baseScheduled = {
      jurisdiction: "orange",
      bodySlug: "council",
      platform: MeetingPlatform.Legistar,
      date: "2027-01-12",
      startTime: "18:00",
      location: "Council Chamber",
      meetingType: MeetingType.Regular,
      name: "City Council",
      agendaUrl: null,
      agendaExtractUrl: null,
      minutesUrl: null,
      videoUrl: null,
      platformKeys: [{ keyType: PlatformKeyType.LegistarEventId, keyValue: "1842" }],
      agendaItems: [],
      minutesText: null,
      unplacedDocuments: null,
      documentAccess: OPEN_DOWNLOAD_ACCESS,
      scheduled: true,
    } as const;

    const valid = finalizeParsedMeeting(baseScheduled);
    expect(valid.scheduled).toBe(true);
    expect(valid.scheduledLinks).toBeNull();

    const validWithLinks = finalizeParsedMeeting({
      ...baseScheduled,
      scheduledLinks: {
        agendaUrl: "https://example.invalid/agenda.pdf",
        videoUrl: "https://example.invalid/video",
      },
    });
    expect(validWithLinks.scheduledLinks).toEqual({
      agendaUrl: "https://example.invalid/agenda.pdf",
      videoUrl: "https://example.invalid/video",
    });
    expect(Object.isFrozen(validWithLinks.scheduledLinks)).toBe(true);

    expect(() =>
      finalizeParsedMeeting({
        ...baseScheduled,
        scheduledLinks: { agendaUrl: null, videoUrl: null },
      }),
    ).toThrow(/scheduledLinks must carry at least one http\(s\) link/);
    expect(() =>
      finalizeParsedMeeting({
        ...baseScheduled,
        scheduledLinks: { agendaUrl: "ftp://example.invalid/a.pdf", videoUrl: null },
      }),
    ).toThrow(/scheduledLinks\.agendaUrl must be an http\(s\) URL/);
    expect(() =>
      finalizeParsedMeeting({
        ...baseScheduled,
        scheduledLinks: { agendaUrl: null, videoUrl: "mailto:clerk@example.invalid" },
      }),
    ).toThrow(/scheduledLinks\.videoUrl must be an http\(s\) URL/);
    expect(() =>
      finalizeParsedMeeting({
        ...baseScheduled,
        scheduledLinks: {
          agendaUrl: "https://example.invalid/agenda?a=1&amp;b=2",
          videoUrl: null,
        },
      }),
    ).toThrow(/scheduledLinks\.agendaUrl contains HTML-entity residue/);

    expect(() => finalizeParsedMeeting({ ...baseScheduled, date: "" })).toThrow(
      /scheduled meeting must carry a non-empty ISO date/,
    );
    expect(() => finalizeParsedMeeting({ ...baseScheduled, meetingType: MeetingType.Cancelled })).toThrow(
      /scheduled meeting must not have meetingType 'cancelled'/,
    );
    expect(() => finalizeParsedMeeting({ ...baseScheduled, platformKeys: [] })).toThrow(
      /scheduled meeting must carry at least one platformKey/,
    );
    const badVariants = [
      { ...baseScheduled, agendaUrl: "https://example.invalid/a.pdf" },
      { ...baseScheduled, agendaExtractUrl: "https://example.invalid/ae.pdf" },
      { ...baseScheduled, minutesUrl: "https://example.invalid/m.pdf" },
      { ...baseScheduled, videoUrl: "https://example.invalid/v.mp4" },
      { ...baseScheduled, minutesText: "Approved." },
      { ...baseScheduled, agendaItems: _cleanPartial().agendaItems },
    ];
    for (const bad of badVariants) {
      expect(() => finalizeParsedMeeting(bad)).toThrow(
        /scheduled meeting must carry no published URLs, minutes text, or agenda items/,
      );
    }
  });
});
