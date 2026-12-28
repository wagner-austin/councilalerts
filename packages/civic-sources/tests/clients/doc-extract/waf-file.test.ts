import { describe, expect, it } from "vitest";
import { createRealExtractClient } from "../../../src/clients/doc-extract-client.js";
import { createRealHttpClient } from "@councilalerts/shared";
import { HttpStatusError } from "@councilalerts/shared";
import { installDocExtractFixture, stub } from "./_harness.js";

installDocExtractFixture();

const AGENDA = "https://pub-yorbalinda.escribemeetings.com/FileStream.ashx?DocumentId=2558";

describe("createRealExtractClient.fetchWafFile (real HTTP)", () => {
  it("asks /files/waf for the file with x-api-key and hands back the bytes served", async () => {
    stub.setResponse({ status: 200, body: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00]), contentType: "application/pdf" });
    const client = createRealExtractClient(stub.url, "key-abc", createRealHttpClient());
    const bytes = await client.fetchWafFile(AGENDA);
    expect([...bytes]).toEqual([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00]);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    const url = new URL(stub.url + recorded.path);
    expect([recorded.method, url.pathname, url.searchParams.get("url"), recorded.headers["x-api-key"]]).toEqual([
      "GET",
      "/files/waf",
      AGENDA,
      "key-abc",
    ]);
  });

  it("throws HttpStatusError naming the route and the file on any other status", async () => {
    stub.setResponse({ status: 400, body: '{"error":"WAF_FILE_HOST_REFUSED"}', contentType: "application/json" });
    const client = createRealExtractClient(stub.url, "k", createRealHttpClient());
    const rejection = await client.fetchWafFile(AGENDA).then(
      (): unknown => {
        throw new Error("expected rejection");
      },
      (reason: unknown): unknown => reason,
    );
    if (!(rejection instanceof HttpStatusError)) {
      throw new Error("expected HttpStatusError");
    }
    expect([rejection.status, rejection.message]).toEqual([
      400,
      `doc-extract-api GET /files/waf for ${AGENDA} failed (400): {"error":"WAF_FILE_HOST_REFUSED"}`,
    ]);
  });
});
