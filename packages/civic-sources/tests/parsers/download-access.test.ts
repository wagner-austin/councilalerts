import { describe, expect, it } from "vitest";

import {
  OPEN_DOWNLOAD_ACCESS,
  encodeDownloadAccess,
  makeHeadersDownloadAccess,
} from "../../src/parsers/download-access.js";

describe("OPEN_DOWNLOAD_ACCESS", () => {
  it("is the open discriminant", () => {
    expect(OPEN_DOWNLOAD_ACCESS.kind).toBe("open");
  });

  it("is frozen so consumers cannot mutate the shared singleton", () => {
    expect(Object.isFrozen(OPEN_DOWNLOAD_ACCESS)).toBe(true);
  });
});

describe("makeHeadersDownloadAccess", () => {
  it("returns a frozen headers variant with a frozen inner bag", () => {
    const access = makeHeadersDownloadAccess({
      "User-Agent": "Mozilla/5.0",
      Referer: "https://simbli.example.com/Meetings/ViewMeeting.aspx",
    });
    if (access.kind !== "headers") {
      throw new Error(
        `expected kind="headers", got ${JSON.stringify(access.kind)}`,
      );
    }
    expect(Object.isFrozen(access)).toBe(true);
    expect(Object.isFrozen(access.headers)).toBe(true);
    expect(access.headers).toEqual({
      "User-Agent": "Mozilla/5.0",
      Referer: "https://simbli.example.com/Meetings/ViewMeeting.aspx",
    });
  });

  it("copies the input so mutating the source afterwards does not leak", () => {
    const source: Record<string, string> = { "User-Agent": "A" };
    const access = makeHeadersDownloadAccess(source);
    source["User-Agent"] = "B";
    if (access.kind !== "headers") {
      throw new Error(
        `expected kind="headers", got ${JSON.stringify(access.kind)}`,
      );
    }
    expect(access.headers["User-Agent"]).toBe("A");
  });

  it("accepts an empty record (produces an empty headers bag)", () => {
    const access = makeHeadersDownloadAccess({});
    if (access.kind !== "headers") {
      throw new Error(
        `expected kind="headers", got ${JSON.stringify(access.kind)}`,
      );
    }
    expect(Object.keys(access.headers).sort()).toEqual([]);
  });

  it("throws when a header value is not a string (field-tagged)", () => {

    const bad: Readonly<Record<string, unknown>> = Object.freeze({
      "User-Agent": 123,
    });
    expect(() => makeHeadersDownloadAccess(bad)).toThrow(
      /makeHeadersDownloadAccess: header "User-Agent" value must be a string, got number/,
    );
  });
});

describe("encodeDownloadAccess", () => {
  it("encodes the open variant to {kind: 'open'}", () => {
    expect(encodeDownloadAccess(OPEN_DOWNLOAD_ACCESS)).toEqual({ kind: "open" });
  });

  it("encodes a headers variant preserving the exact bag", () => {
    const access = makeHeadersDownloadAccess({
      "User-Agent": "UA/1.0",
      Referer: "https://example.com/",
    });
    expect(encodeDownloadAccess(access)).toEqual({
      kind: "headers",
      headers: {
        "User-Agent": "UA/1.0",
        Referer: "https://example.com/",
      },
    });
  });
});
