import {
  describe,
  expect,
  it,
} from "vitest";
import type {
  LegistarMatter,
  LegistarMatterAttachment,
} from "../../../src/clients/legistar/types.js";
import type { LegistarMinutesMatter } from "../../../src/clients/legistar/minutes.js";
import { buildMinutesFilesByDate, MeetingType, minutesUrlForSession } from "@councilalerts/civic-sources";
import {
  filterMinutesMatters as filterLegistarMinutesMatters,
} from "../../../src/clients/legistar/attachments.js";
import { legistarMinutesApproval } from "../../../src/clients/legistar/minutes.js";

function attachment(name: string, id: number): LegistarMatterAttachment {
  return {
    attachmentId: id,
    name,
    hyperlink: `https://x.legistar1.com/x/attachments/${String(id)}.pdf`,
    isHyperlink: false,
  };
}

function join(
  matters: readonly LegistarMinutesMatter[],
  dates: ReadonlySet<string>,
  type: MeetingType = MeetingType.Regular,
): ReadonlyMap<string, string> {
  const files = buildMinutesFilesByDate(matters.map(legistarMinutesApproval), dates, null);
  return new Map(
    [...files.keys()].flatMap((date) => {
      const minutes = minutesUrlForSession(files, date, type);
      return minutes === null ? [] : [[date, minutes] as const];
    }),
  );
}

describe("filterLegistarMinutesMatters", () => {
  function matter(matterId: number, title: string | null): LegistarMatter {
    return { matterId, bodyId: 138, file: null, title, typeName: null, introDate: null };
  }
  const matters: readonly LegistarMatter[] = [
    matter(1, "APPROVAL OF MINUTES"),
    matter(2, "COMMITTEE MEETING MINUTES"),
    matter(3, null),
    matter(4, "  approval of minutes  "),
    matter(5, "APPROVAL OF MINUTES - FINANCING CORPORATION"),
  ];

  it("keeps the matters whose title the declared pattern matches (OCSD's pattern)", () => {
    const out = filterLegistarMinutesMatters(matters, /^ *APPROVAL OF MINUTES *$/i);
    expect(out.map((m) => [m.matterId, m.title])).toEqual([
      [1, "APPROVAL OF MINUTES"],
      [4, "  approval of minutes  "],
    ]);
  });

  it("returns an empty list when no title matches", () => {
    expect(filterLegistarMinutesMatters(matters, /^ *Approve and Adopt Minutes *$/i)).toEqual([]);
  });
});

describe("legistarMinutesApproval", () => {
  it("carries the title and each attachment its name reads as a plain document", () => {
    expect(
      legistarMinutesApproval({
        title: "Approve and Adopt Minutes",
        attachments: [
          attachment("2026-04-07 rm", 1),
          attachment("4.20.26 SC - 2 Emails", 2),
          attachment("April 14, 2026, Regular Meeting minutes", 3),
        ],
      }),
    ).toEqual({
      title: "Approve and Adopt Minutes",
      files: [
        { name: "2026-04-07 rm", url: "https://x.legistar1.com/x/attachments/1.pdf", holdsMinutes: false },
        {
          name: "April 14, 2026, Regular Meeting minutes",
          url: "https://x.legistar1.com/x/attachments/3.pdf",
          holdsMinutes: true,
        },
      ],
    });
  });
});

describe("Legistar minutes matters joined by buildMinutesFilesByDate and minutesUrlForSession", () => {
  const huntingtonBeachDates = new Set(["2026-04-07", "2026-04-20", "2026-04-21", "2026-04-28"]);

  it("joins dated minutes attachments to the body's meetings, never its correspondence (Huntington Beach)", () => {
    const out = join(
      [
        {
          title: "Approve and Adopt Minutes",
          attachments: [attachment("2026-04-07 rm", 1), attachment("4.20.26 SC - 2 Emails", 2)],
        },
        {
          title: "Approve and Adopt Minutes",
          attachments: [
            attachment("Att #1 2026-04-21 rm DRAFT", 3),
            attachment("Att #2 2026-04-28 sm DRAFT", 4),
          ],
        },
      ],
      huntingtonBeachDates,
    );
    expect([...out]).toEqual([
      ["2026-04-07", "https://x.legistar1.com/x/attachments/1.pdf"],
      ["2026-04-21", "https://x.legistar1.com/x/attachments/3.pdf"],
      ["2026-04-28", "https://x.legistar1.com/x/attachments/4.pdf"],
    ]);
  });

  it("dates an undated Minutes attachment from its matter title (Newport Beach)", () => {
    const out = join(
      [
        {
          title: "Minutes for the March 10, 2026, City Council Meeting",
          attachments: [attachment("Minutes", 7)],
        },
      ],
      new Set(["2026-03-10"]),
    );
    expect(out.get("2026-03-10")).toBe("https://x.legistar1.com/x/attachments/7.pdf");
  });

  it("takes no title date for an undated attachment not named for minutes (City of Orange staff report)", () => {
    const out = join(
      [
        {
          title: "Approval of minutes of the City of Orange City Council Regular Meeting held on April 14, 2026",
          attachments: [attachment("Staff Report", 8), attachment("Exhibit A", 9)],
        },
      ],
      new Set(["2026-04-14"]),
    );
    expect(out.size).toBe(0);
  });

  it("skips a date the body did not meet on (San Clemente's Zoning Administrator minutes)", () => {
    const out = join(
      [
        {
          title: "APPROVE THE SPECIAL AND REGULAR CITY COUNCIL MEETING MINUTES",
          attachments: [attachment("April 20, 2026 Zoning Administrator Minutes", 10)],
        },
      ],
      new Set(["2026-04-21"]),
    );
    expect(out.size).toBe(0);
  });

  it("skips an attachment naming two of the body's meeting dates", () => {
    const out = join(
      [{ title: "MINUTES", attachments: [attachment("03-31-2026 and 04-07-2026 Minutes", 11)] }],
      new Set(["2026-03-31", "2026-04-07"]),
    );
    expect(out.size).toBe(0);
  });

  it("keeps the first attachment for a date, in the order given", () => {
    const out = join(
      [
        { title: "MINUTES", attachments: [attachment("03-03-2026 Minutes AMENDED", 12)] },
        { title: "MINUTES", attachments: [attachment("1. 03-03-2026 Draft Minutes", 13)] },
      ],
      new Set(["2026-03-03"]),
    );
    expect(out.get("2026-03-03")).toBe("https://x.legistar1.com/x/attachments/12.pdf");
  });

  it("gives each of a day's sessions the file naming it, and a cancelled meeting none (Westminster 2025-09-24)", () => {

    const matters = [
      {
        title: "Minutes of the City Council and the Successor Agency to the Westminster Redevelopment Agency.",
        attachments: [attachment("09-24-2025_SpecialMtg-Min DRAFT", 14)],
      },
      {
        title: "Minutes of the City Council and the Successor Agency to the Westminster Redevelopment Agency.",
        attachments: [attachment("09-24-2025_RegMtg-Min DRAFT", 15)],
      },
    ];
    const dates = new Set(["2025-09-24"]);
    expect([
      join(matters, dates, MeetingType.Special).get("2025-09-24"),
      join(matters, dates, MeetingType.Regular).get("2025-09-24"),
      join(matters, dates, MeetingType.Cancelled).size,
    ]).toEqual(["https://x.legistar1.com/x/attachments/14.pdf", "https://x.legistar1.com/x/attachments/15.pdf", 0]);
  });
});
