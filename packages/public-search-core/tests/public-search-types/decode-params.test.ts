import {
  describe,
  expect,
  it,
} from "vitest";
import {
  DEFAULT_PAGE_LIMIT,
  DEFAULT_SEARCH_LIMIT,
  MAX_PAGE_LIMIT,
  MAX_SEARCH_LIMIT,
  decodePublicDocumentPagesParams,
  decodePublicSearchParams,
} from "../../src/public-search-types.js";
import { PublicSearchSort } from "../../src/archive-types.js";

describe("decodePublicSearchParams", () => {
  it("decodes valid params with defaults", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=budget"));
    expect(result).toStrictEqual({
      ok: true,
      value: {
        query: "budget",
        offset: 0,
        limit: DEFAULT_SEARCH_LIMIT,
        meetingDateOverride: undefined,
        docTypeOverride: undefined,
        jurisdictionsOverride: undefined,
        bodyOverride: undefined,
        sortOverride: undefined,
      },
    });
  });

  it("decodes all params including explicit facet overrides", () => {
    const result = decodePublicSearchParams(new URLSearchParams(
      "q=pension+fund&limit=10&offset=20&date=2026-06-23&type=agenda&jurisdiction=irvine&sort=date",
    ));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value).toStrictEqual({
      query: "pension fund",
      offset: 20,
      limit: 10,
      meetingDateOverride: "2026-06-23",
      docTypeOverride: "agenda",
      jurisdictionsOverride: ["irvine"],
      bodyOverride: undefined,
      sortOverride: PublicSearchSort.Date,
    });
  });

  it("decodes either sort the search function has, and a blank one as none", () => {
    const relevance = decodePublicSearchParams(new URLSearchParams("q=budget&sort=relevance"));
    if (!relevance.ok) throw new Error("expected ok");
    expect(relevance.value.sortOverride).toBe(PublicSearchSort.Relevance);
    const blank = decodePublicSearchParams(new URLSearchParams("q=budget&sort=%20"));
    if (!blank.ok) throw new Error("expected ok");
    expect(blank.value.sortOverride).toBeUndefined();
  });

  it("refuses a sort the search function does not have", () => {
    expect(decodePublicSearchParams(new URLSearchParams("q=budget&sort=newest"))).toStrictEqual({
      ok: false,
      error: "query parameter 'sort' must be 'relevance' or 'date'",
    });
  });

  it("decodes a comma list of agencies, trimmed, without blanks or repeats", () => {

    const result = decodePublicSearchParams(
      new URLSearchParams("q=budget&jurisdiction=%20irvine%20,,oc-san,irvine"),
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.jurisdictionsOverride).toStrictEqual(["irvine", "oc-san"]);
  });

  it("treats a jurisdiction list that names nothing as no filter at all", () => {

    const result = decodePublicSearchParams(new URLSearchParams("q=budget&jurisdiction=%20,%20,"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.jurisdictionsOverride).toBeUndefined();
    expect(decodePublicSearchParams(new URLSearchParams("jurisdiction=,"))).toStrictEqual({
      ok: false,
      error: "query parameter 'q' is required unless a filter (jurisdiction, body, type or date) is given",
    });
  });

  it("trims whitespace from query", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=  budget  "));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.query).toBe("budget");
  });

  it("caps limit at MAX_SEARCH_LIMIT", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=test&limit=999"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.limit).toBe(MAX_SEARCH_LIMIT);
  });

  it("clamps limit to minimum 1", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=test&limit=0"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.limit).toBe(1);
  });

  it("clamps offset to minimum 0", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=test&offset=-5"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.offset).toBe(0);
  });

  it("returns error when q is missing and no filter is given", () => {
    const result = decodePublicSearchParams(new URLSearchParams(""));
    expect(result).toStrictEqual({
      ok: false,
      error: "query parameter 'q' is required unless a filter (jurisdiction, body, type or date) is given",
    });
  });

  it("returns error when q is whitespace-only and every filter is blank", () => {

    const result = decodePublicSearchParams(new URLSearchParams("q=   &type=&body=%20"));
    expect(result).toStrictEqual({
      ok: false,
      error: "query parameter 'q' is required unless a filter (jurisdiction, body, type or date) is given",
    });
  });

  it("admits a filter-only listing with an empty query", () => {

    const result = decodePublicSearchParams(
      new URLSearchParams("jurisdiction=irvine&body=finance-commission"),
    );
    expect(result).toStrictEqual({
      ok: true,
      value: {
        query: "",
        offset: 0,
        limit: DEFAULT_SEARCH_LIMIT,
        meetingDateOverride: undefined,
        docTypeOverride: undefined,
        jurisdictionsOverride: ["irvine"],
        bodyOverride: "finance-commission",
        sortOverride: undefined,
      },
    });
  });

  it("admits a date-only listing and trims the filter values", () => {
    const result = decodePublicSearchParams(new URLSearchParams("date=%202026-09-22%20"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.query).toBe("");
    expect(result.value.meetingDateOverride).toBe("2026-09-22");
  });

  it("admits a type-only listing", () => {
    const result = decodePublicSearchParams(new URLSearchParams("type=minutes"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.docTypeOverride).toBe("minutes");
  });

  it("returns error when limit is not a number", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=test&limit=abc"));
    expect(result).toStrictEqual({ ok: false, error: "query parameter 'limit' must be a safe integer" });
  });

  it("returns error when offset is not a number", () => {
    const result = decodePublicSearchParams(new URLSearchParams("q=test&offset=abc"));
    expect(result).toStrictEqual({ ok: false, error: "query parameter 'offset' must be a safe integer" });
  });
});

describe("decodePublicDocumentPagesParams", () => {
  it("decodes with defaults", () => {
    const result = decodePublicDocumentPagesParams(
      "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      new URLSearchParams(""),
    );
    expect(result).toStrictEqual({
      ok: true,
      value: {
        documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        offset: 0,
        limit: DEFAULT_PAGE_LIMIT,
      },
    });
  });

  it("decodes explicit limit and offset", () => {
    const result = decodePublicDocumentPagesParams("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", new URLSearchParams("limit=5&offset=10"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value).toStrictEqual({
      documentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      offset: 10,
      limit: 5,
    });
  });

  it("caps limit at MAX_PAGE_LIMIT", () => {
    const result = decodePublicDocumentPagesParams("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", new URLSearchParams("limit=100"));
    if (!result.ok) throw new Error("expected ok");
    expect(result.value.limit).toBe(MAX_PAGE_LIMIT);
  });

  it("returns error when documentId is empty", () => {
    const result = decodePublicDocumentPagesParams("", new URLSearchParams(""));
    expect(result).toStrictEqual({ ok: false, error: "document id is required" });
  });

  it("returns error when documentId is whitespace-only", () => {
    const result = decodePublicDocumentPagesParams("   ", new URLSearchParams(""));
    expect(result).toStrictEqual({ ok: false, error: "document id is required" });
  });

  it("returns error when limit is not a number", () => {
    const result = decodePublicDocumentPagesParams("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", new URLSearchParams("limit=x"));
    expect(result).toStrictEqual({ ok: false, error: "query parameter 'limit' must be a safe integer" });
  });

  it("returns error when offset is not a number", () => {
    const result = decodePublicDocumentPagesParams("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", new URLSearchParams("offset=y"));
    expect(result).toStrictEqual({ ok: false, error: "query parameter 'offset' must be a safe integer" });
  });
});

describe("public database parameter boundaries", () => {
  const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  for (const parameter of ["limit", "offset"]) {
    it.each(["1.5", "-0.5", "Infinity", "-Infinity", "NaN", "abc", "", " ", "9007199254740992"])(
      `rejects ${parameter}=%s before clamping or querying`,
      (value) => {
        const params = new URLSearchParams({ q: "brea", [parameter]: value });
        const expected = { ok: false, error: `query parameter '${parameter}' must be a safe integer` };
        expect(decodePublicSearchParams(params)).toStrictEqual(expected);
        expect(decodePublicDocumentPagesParams(id, params)).toStrictEqual(expected);
      },
    );
  }

  it.each(["2147483648", "9007199254740991"])("rejects offset=%s beyond int4", (offset) => {
    const params = new URLSearchParams({ q: "brea", offset });
    const expected = { ok: false, error: "query parameter 'offset' must not exceed 2147483647" };
    expect(decodePublicSearchParams(params)).toStrictEqual(expected);
    expect(decodePublicDocumentPagesParams(id, params)).toStrictEqual(expected);
  });

  it("admits the largest database offset and preserves the page-size cap", () => {
    const params = new URLSearchParams("q=brea&offset=2147483647&limit=999");
    const search = decodePublicSearchParams(params);
    if (!search.ok) throw new Error(search.error);
    expect(search.value.offset).toBe(2147483647);
    expect(search.value.limit).toBe(MAX_SEARCH_LIMIT);
    expect(decodePublicDocumentPagesParams(` ${id} `, params)).toStrictEqual({
      ok: true, value: { documentId: id, offset: 2147483647, limit: MAX_PAGE_LIMIT },
    });
  });

  it.each(["2026-02-30", "2025-02-29", "2026-13-01", "today"])(
    "rejects a nonexistent or malformed calendar date %s",
    (date) => {
      const result = decodePublicSearchParams(new URLSearchParams({ date }));
      if (result.ok) throw new Error("invalid date accepted");
      expect(result.error).toContain("search date");
      expect(result.error).toMatch(/YYYY-MM-DD|real calendar date/);
    },
  );

  it("rejects year zero, which Postgres dates cannot store", () => {
    expect(decodePublicSearchParams(new URLSearchParams("date=0000-01-01"))).toStrictEqual({
      ok: false, error: "search date must have a year from 0001 to 9999",
    });
  });

  it.each(["2024-02-29", "0001-01-01", "9999-12-31"])("admits calendar date %s", (date) => {
    const result = decodePublicSearchParams(new URLSearchParams({ date }));
    if (!result.ok) throw new Error(result.error);
    expect(result.value.meetingDateOverride).toBe(date);
  });

  it.each(["abc", "not-a-uuid", "' OR 1=1 --", "000273b3-405a-4e75-910e-6cb745a387cg"])(
    "rejects malformed document id %s",
    (invalid) => {
      const result = decodePublicDocumentPagesParams(invalid, new URLSearchParams());
      if (result.ok) throw new Error("invalid document id accepted");
      expect(result.error).toContain("document id must be a UUID");
    },
  );
});

describe("dates typed into the search box", () => {
  it.each(["brea 2026-02-30", "brea February 30, 2026", "brea 02/30/2026"])(
    "rejects an impossible inferred date in %s",
    (q) => {
      const result = decodePublicSearchParams(new URLSearchParams({ q }));
      if (result.ok) throw new Error("invalid search date accepted");
      expect(result.error).toContain("search date is not a real calendar date");
    },
  );

  it("validates the explicit date that overrides a date from the query", () => {
    const result = decodePublicSearchParams(new URLSearchParams({
      q: "brea 2026-02-30", date: "2026-02-28",
    }));
    if (!result.ok) throw new Error(result.error);
    expect(result.value.meetingDateOverride).toBe("2026-02-28");
  });

  it("retains a valid date inferred from prose without setting an override", () => {
    const result = decodePublicSearchParams(new URLSearchParams({ q: "brea February 28, 2026" }));
    if (!result.ok) throw new Error(result.error);
    expect(result.value.query).toBe("brea February 28, 2026");
    expect(result.value.meetingDateOverride).toBeUndefined();
  });
});
