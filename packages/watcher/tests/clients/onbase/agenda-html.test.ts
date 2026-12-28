import { Buffer } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRealOnBaseClient } from "../../../src/clients/onbase/factory.js";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";

import { UA } from "./_helpers.js";

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

describe("createRealOnBaseClient.getAgendaHtml (real HTTP)", () => {
  const AGENDA_HTML =
    "<div>PUBLIC HEARINGS<br/>1.<br/>CONDITIONAL USE PERMIT</div>";

  it("constructs the ViewAgenda URL with instanceCode + meetingId + doctype and returns the body", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from(AGENDA_HTML, "utf-8"),
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    const body = await client.getAgendaHtml({
      meetingId: 5186,
      instanceCode: "ZA",
      doctype: 1,
    });
    expect(body).toBe(AGENDA_HTML);

    expect(stub.recorded).toHaveLength(1);
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    const url = new URL(stub.url + recorded.path);
    expect(url.pathname).toBe("/OnBaseAgendaOnlineZA/Documents/ViewAgenda");
    expect(url.searchParams.get("meetingId")).toBe("5186");
    expect(url.searchParams.get("type")).toBe("agenda");
    expect(url.searchParams.get("doctype")).toBe("1");
    expect(recorded.headers["x-requested-with"]).toBe("XMLHttpRequest");
    expect(recorded.headers["accept"]).toBe("*/*");
    expect(recorded.headers["user-agent"]).toBe(UA);
  });

  it("preserves case in the instanceCode segment (server routing is case-sensitive)", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from("ok", "utf-8"),
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await client.getAgendaHtml({ meetingId: 1, instanceCode: "FC", doctype: 1 });
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(new URL(stub.url + recorded.path).pathname).toBe(
      "/OnBaseAgendaOnlineFC/Documents/ViewAgenda",
    );
  });

  it("supports the bare instance (empty instanceCode → /OnBaseAgendaOnline/)", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from("ok", "utf-8"),
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await client.getAgendaHtml({ meetingId: 7, instanceCode: "", doctype: 1 });
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(new URL(stub.url + recorded.path).pathname).toBe(
      "/OnBaseAgendaOnline/Documents/ViewAgenda",
    );
  });

  it("threads doctype=2 onto the URL when requested (minutes render)", async () => {
    stub.setResponse({
      status: 200,
      body: Buffer.from("ok", "utf-8"),
      contentType: "text/html",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await client.getAgendaHtml({ meetingId: 9, instanceCode: "SC", doctype: 2 });
    const recorded = stub.recorded[0];
    if (recorded === undefined) {
      throw new Error("expected one recorded request");
    }
    expect(new URL(stub.url + recorded.path).searchParams.get("doctype")).toBe("2");
  });

  it("throws with the meetingId + status + body snippet when the response is not 200", async () => {
    stub.setResponse({
      status: 404,
      body: Buffer.from("Not found", "utf-8"),
      contentType: "text/plain",
    });
    const client = createRealOnBaseClient(stub.url, "irvine", UA, createRealHttpClient());
    await expect(
      client.getAgendaHtml({ meetingId: 9999, instanceCode: "ZA", doctype: 1 }),
    ).rejects.toThrow(/OnBase ViewAgenda failed for meetingId=9999 \(404\): Not found/);
  });
});
