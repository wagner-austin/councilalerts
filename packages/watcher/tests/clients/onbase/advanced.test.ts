import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { decodeOnBaseAdvancedSearchResponse } from "../../../src/clients/onbase/advanced.js";
import { createRealOnBaseClient } from "../../../src/clients/onbase/factory.js";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";

import { UA } from "./_helpers.js";

const SEARCH_FIXTURE = {
  Data: [
    {
      ID: "AUAoC0L9Sz58dEnc1=",
      IV: null,
      Checksum: null,
      Name: "MEETING: 2/20/2024 - ITEM #5",
      Summary: "ANALYSIS ANNUAL COMPREHENSIVE FINANCIAL REPORT",
      Score: 100.0,
      DisplayType: null,
    },
    {
      ID: "Abe5N9Qf1=",
      IV: null,
      Checksum: null,
      Name: "MEETING: 5/20/2024 - ITEM #6",
      Summary: "A RESOLUTION OF THE CITY COUNCIL",
      Score: 51.0,
      DisplayType: null,
    },
  ],
};

describe("decodeOnBaseAdvancedSearchResponse", () => {
  it("decodes a real-shape FullTextSearch payload", () => {
    const out = decodeOnBaseAdvancedSearchResponse(SEARCH_FIXTURE);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      documentId: "AUAoC0L9Sz58dEnc1=",
      name: "MEETING: 2/20/2024 - ITEM #5",
      summary: "ANALYSIS ANNUAL COMPREHENSIVE FINANCIAL REPORT",
      score: 100.0,
    });
  });

  it("rejects non-record envelopes", () => {
    expect(() => decodeOnBaseAdvancedSearchResponse("nope")).toThrow(
      /FullTextSearch must be an object/,
    );
  });

  it("rejects non-array Data", () => {
    expect(() => decodeOnBaseAdvancedSearchResponse({ Data: "not-array" })).toThrow(
      /FullTextSearch\.Data must be an array/,
    );
  });

  it("rejects non-object hit entry", () => {
    expect(() =>
      decodeOnBaseAdvancedSearchResponse({ Data: ["not-record"] }),
    ).toThrow(/FullTextSearch\[0\] must be an object/);
  });
});

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealOnBaseClient.advancedSearch (real HTTP)", () => {
  it("constructs the documented FullTextSearch body and decodes hits", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify(SEARCH_FIXTURE),
      contentType: "application/json",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    const out = await client.advancedSearch({
      searchText: "irvine",
      fromDate: "2024-01-01T08:00:00.000Z",
      toDate: "2024-12-31T08:00:00.000Z",
      docTypeId: 162,
      keywords: [
        { id: "103", value: "", operator: "=" },
        { id: "105", value: "", operator: ">=" },
      ],
      queryLimit: 0,
    });
    expect(out).toHaveLength(2);
    expect(out[0]?.score).toBe(100);

    const recorded = stub.recorded[0];
    if (recorded === undefined) throw new Error("expected a recorded request");
    expect(recorded.path).toBe("/OnBase/api/DocumentType/FullTextSearch");
    expect(recorded.method).toBe("POST");
    const body: unknown = JSON.parse(recorded.body);
    expect(body).toEqual({
      SearchText: "irvine",
      FromDate: "2024-01-01T08:00:00.000Z",
      ToDate: "2024-12-31T08:00:00.000Z",
      DocTypeID: 162,
      Keywords: [
        { ID: "103", Value: "", KeywordOperator: "=" },
        { ID: "105", Value: "", KeywordOperator: ">=" },
      ],
      QueryLimit: 0,
    });
  });

  it("throws on non-200", async () => {
    stub.setResponse({
      status: 500,
      body: "Internal Server Error",
      contentType: "text/plain",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await expect(
      client.advancedSearch({
        searchText: "irvine",
        fromDate: "2024-01-01",
        toDate: "2024-12-31",
        docTypeId: 162,
        keywords: [],
        queryLimit: 0,
      }),
    ).rejects.toThrow(
      "OnBase Advanced FullTextSearch failed (500) for 2024-01-01..2024-12-31: Internal Server Error",
    );
  });

  it("throws when the body is not valid JSON", async () => {
    stub.setResponse({
      status: 200,
      body: "not-json",
      contentType: "application/json",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await expect(
      client.advancedSearch({
        searchText: "irvine",
        fromDate: "x",
        toDate: "y",
        docTypeId: 162,
        keywords: [],
        queryLimit: 0,
      }),
    ).rejects.toThrow(/x\.\.y FullTextSearch response is not valid JSON/);
  });
});
