import { Buffer } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { OnBaseDocumentType } from "../../../src/clients/onbase/download.js";
import { createRealOnBaseClient } from "../../../src/clients/onbase/factory.js";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";

import { UA } from "./_helpers.js";

describe("OnBaseDocumentType", () => {
  it("registers Agenda as 1 and Minutes as 2", () => {
    expect(OnBaseDocumentType.Agenda).toBe(1);
    expect(OnBaseDocumentType.Minutes).toBe(2);
  });
});

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealOnBaseClient.getAgendaPacket (real HTTP)", () => {
  const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

  it("constructs the DownloadFileBytes URL and returns it with the PDF bytes", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from(PDF_BYTES),
      contentType: "application/pdf",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    const packet = await client.getAgendaPacket({ meetingId: 1284, instanceCode: "za" });
    expect(packet).toEqual({
      url: `${stub.url}/OnBaseAgendaOnlineZA/Documents/DownloadFileBytes/AgendaPacket.pdf?documentType=5&meetingId=1284`,
      bytes: PDF_BYTES,
    });

    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(recorded.path).toBe(
      "/OnBaseAgendaOnlineZA/Documents/DownloadFileBytes/AgendaPacket.pdf?documentType=5&meetingId=1284",
    );
    expect(recorded.headers["user-agent"]).toBe(UA);
  });

  it("returns null when a 200 carries a page in place of a PDF", async () => {
    stub.setResponse({ status: 200, body: "<html><title>Runtime Error</title></html>", contentType: "text/html" });
    const client = createRealOnBaseClient(stub.url, "mission-viejo", UA, createRealHttpClient());
    expect(await client.getAgendaPacket({ meetingId: 8658, instanceCode: "" })).toBeNull();
  });

  it("throws when the response status is not 200", async () => {
    stub.setResponse({
      status: 404,
      body: Buffer.from(new Uint8Array(0)),
      contentType: "application/pdf",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await expect(client.getAgendaPacket({ meetingId: 0, instanceCode: "" })).rejects.toThrow(
      /OnBase DownloadFileBytes failed for AgendaPacket\.pdf \(404\)/,
    );
  });
});
