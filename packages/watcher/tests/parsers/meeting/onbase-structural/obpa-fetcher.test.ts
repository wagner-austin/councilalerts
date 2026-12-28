import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildObpaDateWindows } from "../../../../src/clients/onbase/date-windows.js";
import { createRealOnBaseClient } from "../../../../src/clients/onbase/factory.js";
import {
  createRealHttpClient,
  isRecord,
  startStubServer,
  STEALTH_USER_AGENT,
  type HttpClient,
  type StubServer,
} from "@councilalerts/shared";
import { OBPA_WINDOW_CONCURRENCY } from "../../../../src/parsers/obpa-archive.js";
import {
  extractObpaDate,
  extractObpaMeetingName,
  fetchObpaArchiveMeetings,
  formatObpaRejectionWarning,
  obpaAgencyDistinctiveTokens,
  obpaMeetingNameMatchesAgency,
} from "../../../../src/parsers/meeting/onbase-structural/obpa-fetcher.js";

function buildStubOnBaseClient(stubUrl: string): ReturnType<typeof createRealOnBaseClient> {
  return createRealOnBaseClient(
    stubUrl,
    "test-jurisdiction",
    STEALTH_USER_AGENT,
    createRealHttpClient(),
  );
}

describe("extractObpaDate", () => {
  it("extracts ISO date from standard OBPA hit name", () => {
    expect(extractObpaDate(
      "ZONING ADMINISTRATOR - MEETING: 7/25/2001 - ITEM #AGENDA",
    )).toBe("2001-07-25");
  });

  it("handles two-digit month and day", () => {
    expect(extractObpaDate(
      "SUBDIVISION COMMITTEE - MEETING: 11/13/2024 - ITEM #1",
    )).toBe("2024-11-13");
  });

  it("returns empty string for unrecognizable names", () => {
    expect(extractObpaDate("No date here")).toBe("");
  });

  it("extracts date from the bare ``MEETING DATE: M/D/YYYY`` shape (minutes doc types)", () => {

    expect(extractObpaDate("MEETING DATE: 5/18/2006")).toBe("2006-05-18");
    expect(extractObpaDate("MEETING DATE: 10/15/1998")).toBe("1998-10-15");
  });

  it("opens no meeting for a name that mentions a date without the colon", () => {
    expect(extractObpaDate("NOTES ON THE MEETING 5/18/2006")).toBe("");
  });
});

describe("extractObpaMeetingName", () => {
  it("extracts committee name before ' - MEETING:'", () => {
    expect(extractObpaMeetingName(
      "ZONING ADMINISTRATOR - MEETING: 7/25/2001 - ITEM #AGENDA",
    )).toBe("ZONING ADMINISTRATOR");
  });

  it("returns full name when no separator found", () => {
    expect(extractObpaMeetingName("NO SEPARATOR")).toBe("NO SEPARATOR");
  });
});

describe("fetchObpaArchiveMeetings (stub server)", () => {
  let stub: StubServer;
  let year: number;

  beforeEach(async () => {
    stub = await startStubServer();

    year = 1970;
  });

  afterEach(async () => {
    await stub.stop();
  });

  it("fetches agendas + minutes, groups by date, returns sorted meetings", async () => {
    const agendaResponse = {
      Data: [

        { ID: "enc-a1", Name: "ZONING ADMINISTRATOR - MEETING: 3/15/2005 - ITEM #AGENDA", Summary: "", Score: 100 },
        { ID: "enc-a2", Name: "ZONING ADMINISTRATOR - MEETING: 1/10/2003 - ITEM #AGENDA", Summary: "", Score: 90 },
      ],
    };
    const minutesResponse = {
      Data: [
        { ID: "enc-m1", Name: "ZONING ADMINISTRATOR - MEETING: 3/15/2005 - ITEM #MINUTES", Summary: "", Score: 100 },
      ],
    };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(agendaResponse), contentType: "application/json" },
      { status: 200, body: JSON.stringify(minutesResponse), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZONING ADMINISTRATOR",
    );

    expect(meetings).toHaveLength(2);
    const m2003 = meetings[0];
    const m2005 = meetings[1];
    if (m2003 === undefined) throw new Error("expected 2003 meeting");
    if (m2005 === undefined) throw new Error("expected 2005 meeting");

    expect(m2003.meetingDate).toBe("2003-01-10");
    expect(m2003.meetingName).toBe("ZONING ADMINISTRATOR");
    expect(m2003.agendaDownloadUrl).toContain("enc-a2");
    expect(m2003.minutesDownloadUrl).toBe(null);

    expect(m2005.meetingDate).toBe("2005-03-15");
    expect(m2005.agendaDownloadUrl).toContain("enc-a1");
    expect(m2005.minutesDownloadUrl).toContain("enc-m1");
  });

  it("returns empty array when OBPA returns no hits", async () => {
    const empty = { Data: [] };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(empty), contentType: "application/json" },
      { status: 200, body: JSON.stringify(empty), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "NONEXISTENT BODY",
    );
    expect(meetings).toHaveLength(0);
  });

  it("sweeps EVERY date window, not one archive-wide query", async () => {

    year = 1979;
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });

    await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZONING ADMINISTRATOR",
    );

    expect(stub.recorded.length).toBe(12);
  });

  it("covers pre-1990 years the old FromDate sentinel excluded", async () => {

    year = 1995;
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });

    await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZONING ADMINISTRATOR",
    );

    const sentFroms = stub.recorded.map((r) => {
      const parsed: unknown = JSON.parse(r.body);
      if (typeof parsed !== "object" || parsed === null) return "";
      const rec: Record<string, unknown> = { ...parsed };
      return typeof rec["FromDate"] === "string" ? rec["FromDate"] : "";
    });

    expect(sentFroms).toContain("1970-01-01T00:00:00.000Z");
    expect(sentFroms).toContain("1972-01-01T00:00:00.000Z");
    expect(sentFroms).toContain("1988-01-01T00:00:00.000Z");
    const preSentinel = sentFroms.filter(
      (f) => Number(f.slice(0, 4)) < 1990,
    );
    expect(preSentinel.length).toBeGreaterThan(0);
  });

  it("dedupes a document that appears in more than one window", async () => {

    year = 1973;
    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [
          {
            ID: "enc-dup",
            Name: "ZONING ADMINISTRATOR - MEETING: 3/15/2005 - ITEM #AGENDA",
            Summary: "",
            Score: 100,
          },
        ],
      }),
      contentType: "application/json",
    });

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZONING ADMINISTRATOR",
    );

    expect(stub.recorded.length).toBeGreaterThan(2);
    expect(meetings).toHaveLength(1);
    const only = meetings[0];
    if (only === undefined) throw new Error("expected one meeting");
    expect(only.meetingDate).toBe("2005-03-15");
  });

  it("propagates HTTP errors from the OBPA API through the typed client", async () => {
    stub.setResponse({
      status: 500,
      body: JSON.stringify({ Message: "server error" }),
      contentType: "application/json",
    });

    await expect(
      fetchObpaArchiveMeetings(
        buildStubOnBaseClient(stub.url),
        stub.url,
        year,
        "ZA",
      ),
    ).rejects.toThrow(/OnBase Advanced FullTextSearch failed \(500\)/);
  });

  it("skips hits with unrecognizable dates", async () => {
    const response = {
      Data: [
        { ID: "enc-1", Name: "ZA - MEETING: 3/15/2005 - ITEM #1", Summary: "", Score: 100 },
        { ID: "enc-2", Name: "ZA - NO DATE HERE", Summary: "", Score: 50 },
      ],
    };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(response), contentType: "application/json" },
      { status: 200, body: JSON.stringify({ Data: [] }), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZA",
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.meetingDate).toBe("2005-03-15");
  });

  it("drops a foreign-committee hit the relevance search ranked in, and says so", async () => {

    const response = {
      Data: [
        {
          ID: "enc-ours",
          Name: "ZONING ADMINISTRATOR - MEETING: 3/15/2005 - ITEM #1",
          Summary: "",
          Score: 100,
        },
        {
          ID: "enc-foreign",
          Name: "IRVINE CHILDREN, YOUTH, AND FAMILIES ADVISORY COMMITTEE - MEETING: 11/20/2024 - ITEM #1",
          Summary: "",
          Score: 99,
        },
      ],
    };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(response), contentType: "application/json" },
      { status: 200, body: JSON.stringify({ Data: [] }), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZONING ADMINISTRATOR",
    );

    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.meetingDate).toBe("2005-03-15");
    expect(meetings[0]?.meetingName).toBe("ZONING ADMINISTRATOR");
  });

  it("announces a rejection rather than dropping it silently", async () => {

    const warning = formatObpaRejectionWarning(
      "ZONING ADMINISTRATOR",
      "2024-11-20",
      "IRVINE CHILDREN, YOUTH, AND FAMILIES ADVISORY COMMITTEE",
    );
    expect(warning).toContain("CHILDREN, YOUTH, AND FAMILIES");
    expect(warning).toContain("ZONING ADMINISTRATOR");
    expect(warning).toContain("2024-11-20");

    expect(warning).toContain("distinctive: ZONING,ADMINISTRATOR");

    expect(warning).toContain("widen the agency declaration");
  });

  it("creates meeting from minutes-only hits (no agenda for that date)", async () => {
    const agendaResponse = { Data: [] };
    const minutesResponse = {
      Data: [
        { ID: "enc-m1", Name: "ZA - MEETING: 6/15/2010 - ITEM #MINUTES", Summary: "", Score: 100 },
      ],
    };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(agendaResponse), contentType: "application/json" },
      { status: 200, body: JSON.stringify(minutesResponse), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZA",
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.meetingDate).toBe("2010-06-15");
    expect(meetings[0]?.agendaDownloadUrl).toBe(null);
    expect(meetings[0]?.minutesDownloadUrl).toContain("enc-m1");
  });

  it("skips minutes hits with unrecognizable dates and dedupes by date", async () => {
    const agendaResponse = { Data: [] };
    const minutesResponse = {
      Data: [
        { ID: "enc-m1", Name: "ZA - MEETING: 6/15/2010 - ITEM #1", Summary: "", Score: 100 },
        { ID: "enc-m2", Name: "ZA - MEETING: 6/15/2010 - ITEM #2", Summary: "", Score: 90 },
        { ID: "enc-bad", Name: "ZA - NO DATE", Summary: "", Score: 50 },
      ],
    };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(agendaResponse), contentType: "application/json" },
      { status: 200, body: JSON.stringify(minutesResponse), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZA",
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.minutesDownloadUrl).toContain("enc-m1");
  });

  it("bounds concurrent windows per doc type and preserves window order for dedup", async () => {

    year = 1985;
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });

    const firstFromDate = buildObpaDateWindows(1985)[0]?.fromDate;
    if (firstFromDate === undefined) throw new Error("expected at least one OBPA window");
    const realHttp = createRealHttpClient();
    const inFlightByDocType = new Map<number, number>();
    const peakByDocType = new Map<number, number>();
    const meteredHttp: HttpClient = {
      ...realHttp,
      post: async (url, options) => {
        const bodyText = typeof options.body === "string" ? options.body : "";
        const parsed: unknown = JSON.parse(bodyText);
        const docTypeId =
          isRecord(parsed) && typeof parsed["DocTypeID"] === "number"
            ? parsed["DocTypeID"]
            : -1;
        const fromDate =
          isRecord(parsed) && typeof parsed["FromDate"] === "string"
            ? parsed["FromDate"]
            : "";
        const nextInFlight = (inFlightByDocType.get(docTypeId) ?? 0) + 1;
        inFlightByDocType.set(docTypeId, nextInFlight);
        peakByDocType.set(
          docTypeId,
          Math.max(peakByDocType.get(docTypeId) ?? 0, nextInFlight),
        );

        const isFirst = fromDate === firstFromDate;
        const delayMs = isFirst ? 25 : 4;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        const res = await realHttp.post(url, options);
        inFlightByDocType.set(docTypeId, (inFlightByDocType.get(docTypeId) ?? 1) - 1);
        const hitId = isFirst ? "enc-first-window" : "enc-later-window";
        const body = docTypeId === 102
          ? JSON.stringify({
            Data: [
              {
                ID: hitId,
                Name: "ZONING ADMINISTRATOR - MEETING: 3/15/2005 - ITEM #AGENDA",
                Summary: "",
                Score: 100,
              },
            ],
          })
          : res.body;
        return { ...res, body };
      },
    };

    const client = createRealOnBaseClient(
      stub.url,
      "test-jurisdiction",
      STEALTH_USER_AGENT,
      meteredHttp,
    );
    const meetings = await fetchObpaArchiveMeetings(
      client,
      stub.url,
      year,
      "ZONING ADMINISTRATOR",
    );

    expect(peakByDocType.get(102)).toBe(OBPA_WINDOW_CONCURRENCY);
    expect(peakByDocType.get(221)).toBe(OBPA_WINDOW_CONCURRENCY);
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.agendaDownloadUrl).toContain("enc-first-window");
  });

  it("uses only the first agenda hit per date (dedup)", async () => {
    const response = {
      Data: [
        { ID: "enc-first", Name: "ZA - MEETING: 3/15/2005 - ITEM #1", Summary: "", Score: 100 },
        { ID: "enc-second", Name: "ZA - MEETING: 3/15/2005 - ITEM #2", Summary: "", Score: 90 },
      ],
    };
    stub.queueResponses([
      { status: 200, body: JSON.stringify(response), contentType: "application/json" },
      { status: 200, body: JSON.stringify({ Data: [] }), contentType: "application/json" },
    ]);

    const meetings = await fetchObpaArchiveMeetings(
      buildStubOnBaseClient(stub.url),
      stub.url,
      year,
      "ZA",
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.agendaDownloadUrl).toContain("enc-first");
  });
});

describe("obpaMeetingNameMatchesAgency — real-corpus acceptance", () => {

  const AGENCY: Readonly<Record<string, string>> = {
    sports: "IRVINE SPORTS COMMITTEE",
    nitm: "NORTH IRVINE TRANSPORTATION MITIGATION COMMITTEE",
    investment: "INVESTMENT ADVISORY/FINANCIAL INVESTMENT COMMITTEE",
    arts: "PUBLIC ARTS COMMITTEE",
    zoning: "ZONING ADMINISTRATOR",
    disabilities: "IRVINE RESIDENTS WITH DISABILITIES",
    health: "HEALTH AND WELLNESS ADVISORY COMMITTEE",
    subdivision: "SUBDIVISION COMMITTEE",
    aquatics: "IRVINE AQUATICS ADVISORY BOARD",
    childcare: "IRVINE CHILD CARE PROJECT",
  };

  const ACCEPTED: readonly (readonly [keyof typeof AGENCY, string])[] = [
    ["aquatics", "IRVINE AQUATICS ADVISORY BOARD"],
    ["aquatics", "IRVINE AQUATICS ADVISORY COMMITTEE REGULAR MEETING"],
    ["aquatics", "IRVINE AQUATICS ADVISORY COMMITTEE REGULAR MEETING CANCELED"],
    ["aquatics", "IRVINE AQUATICS ADVISORY COMMITTEE SPECIAL MEETING"],
    ["childcare", "IRVINE CHILD CARE PROJECT"],
    ["childcare", "IRVINE CHILD CARE PROJECT REGULAR MEETING"],
    ["health", "HEALTH AND WELLNESS ADVISORY COMMITTEE"],
    ["health", "HEALTH & WELLNESS ADVISORY COMMITTEE"],
    ["health", "HEALTH AND WELLNESS ADVISORY COMMITTEE SPECIAL MEETING"],
    ["investment", "INVESTMENT ADVISORY/FINANCIAL INVESTMENT COMMITTEE"],
    ["investment", "INVESTMENT ADVISORY COMMITTEE REGULAR MEETING"],
    ["investment", "INVESTMENT ADVISORY COMMITTEE REGULAR"],

    ["investment", "INVESTMENT ADVISORY COMMITTE REGULAR MEETING"],
    ["nitm", "NORTH IRVINE TRANSPORTATION MITIGATION COMMITTEE"],

    ["nitm", "NORTH IRVINE TRANSPORTATION MITIGATION ADVISORY COMMITTEE SPECIAL MEETING"],
    ["arts", "PUBLIC ARTS COMMITTEE"],
    ["arts", "PUBLIC ARTS COMMITTEE REGULAR MEETING"],
    ["arts", "PUBLIC ARTS COMMITTEE REGULAR MEETING CANCELED"],
    ["arts", "PUBLIC ARTS COMMITTEE SPECIAL MEETING"],
    ["disabilities", "IRVINE RESIDENTS WITH DISABILITIES"],
    ["disabilities", "IRVINE RESIDENTS WITH DISABILITIES ADVISORY COMMITTEE"],

    ["sports", "IRVINE SPORTS COMMITTEE"],
    ["sports", "IRVINE SPORTS ADVISORY COMMITTEE REGULAR MEETING"],
    ["sports", "IRVINE SPORTS ADVISORY COMMITTEE SPECIAL MEETING"],
    ["subdivision", "SUBDIVISION COMMITTEE"],
    ["subdivision", "SUBDIVISION REGULAR MEETING"],
    ["subdivision", "SUBDIVISION COMMITTEE REGULAR MEETING"],
    ["subdivision", "SUBDIVISION REGULAR MEETING (CANCELED)"],
    ["subdivision", "SUBDIVISION COMMITTEE MEETING"],
    ["zoning", "ZONING ADMINISTRATOR"],
    ["zoning", "ZONING ADMINISTRATOR REGULAR MEETING"],
    ["zoning", "ZONING ADMINISTRATOR REGULAR MEETING - CANCELED"],
    ["zoning", "ZONING ADMINISTRATOR MEETING"],
  ];

  it.each(ACCEPTED)("keeps %s: %s", (key, name) => {
    expect(obpaMeetingNameMatchesAgency(AGENCY[key] ?? "", name)).toBe(true);
  });

  it("rejects the document that contaminated two unrelated bodies", () => {

    const foreign = "IRVINE CHILDREN, YOUTH, AND FAMILIES ADVISORY COMMITTEE REGULAR MEETING";
    expect(obpaMeetingNameMatchesAgency(AGENCY["nitm"] ?? "", foreign)).toBe(false);
    expect(obpaMeetingNameMatchesAgency(AGENCY["health"] ?? "", foreign)).toBe(false);
  });

  it("does not let CHILD CARE claim a CHILDREN document on a stem collision", () => {

    expect(
      obpaMeetingNameMatchesAgency(
        AGENCY["childcare"] ?? "",
        "IRVINE CHILDREN, YOUTH, AND FAMILIES ADVISORY COMMITTEE REGULAR MEETING",
      ),
    ).toBe(false);
  });
});

describe("obpaAgencyDistinctiveTokens", () => {
  it("strips boilerplate down to the body-identifying tokens", () => {
    expect(
      obpaAgencyDistinctiveTokens("NORTH IRVINE TRANSPORTATION MITIGATION COMMITTEE"),
    ).toEqual(["NORTH", "TRANSPORTATION", "MITIGATION"]);
  });

  it("splits on punctuation so slashed agencies yield both halves", () => {
    expect(
      obpaAgencyDistinctiveTokens("INVESTMENT ADVISORY/FINANCIAL INVESTMENT COMMITTEE"),
    ).toEqual(["INVESTMENT", "FINANCIAL", "INVESTMENT"]);
  });

  it("falls back to all tokens when every token is generic", () => {

    expect(obpaAgencyDistinctiveTokens("ADVISORY COMMITTEE")).toEqual([
      "ADVISORY",
      "COMMITTEE",
    ]);
  });
});
