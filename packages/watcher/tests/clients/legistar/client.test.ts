import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createRealHttpClient, startStubServer } from "@councilalerts/shared";
import type { StubServer } from "@councilalerts/shared";
import { LEGISTAR_BASE_URL } from "../../../src/clients/legistar/types.js";
import {
  LEGISTAR_PAGE_SIZE,
  buildEventsUrl as buildLegistarEventsUrl,
  buildMattersOfBodiesUrl as buildLegistarMattersOfBodiesUrl,
} from "../../../src/clients/legistar/api-urls.js";
import { createRealLegistarClient } from "../../../src/clients/legistar/client.js";
import { rewriteLegistarToStub } from "./_harness.js";

describe("createRealLegistarClient", () => {
  let stub: StubServer;

  beforeEach(async () => {
    stub = await startStubServer();
  });

  afterEach(async () => {
    await stub.stop();
  });

  it("getEvents passes through bodyId to the URL (unfiltered archive walk)", async () => {
    const body = JSON.stringify([
      {
        EventId: 1472,
        EventBodyId: 138,
        EventBodyName: "BOARD OF DIRECTORS",
        EventDate: "2025-05-28T00:00:00",
        EventTime: "6:00 PM",
        EventLocation: "Board Room",
        EventAgendaFile: "https://x/a.pdf",
        EventMinutesFile: null,
        EventVideoPath: null,
        EventMedia: null,
        EventInSiteURL: "https://x/m",
        EventComment: null,
        EventAgendaStatusName: "Final",
        EventAgendaLastPublishedUTC: "2025-05-22T21:36:18.29",
      },
    ]);
    stub.setResponse({
      status: 200,
      body,
      contentType: "application/json; charset=utf-8",
    });
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "test-ua/1.0", httpClient);
    const events = await client.getEvents([138, 231]);
    expect(client.platform).toBe("legistar");
    expect(client.city).toBe("ocsd");
    expect(events.length).toBe(1);
    expect(events[0]?.eventId).toBe(1472);

    const first = new URL(buildLegistarEventsUrl("ocsd", [138, 231], 0));
    expect(stub.recorded.map((r) => r.path)).toEqual([first.pathname + first.search]);
  });

  it("getEventItems fetches per-event items", async () => {
    const body = JSON.stringify([
      {
        EventItemId: 60138,
        EventItemAgendaSequence: 2,
        EventItemMinutesSequence: 2,
        EventItemAgendaNumber: "1.",
        EventItemTitle: "CALL TO ORDER",
        EventItemMatterId: null,
        EventItemMatterFile: null,
        EventItemPassedFlag: null,
        EventItemActionName: null,
      },
    ]);
    stub.setResponse({
      status: 200,
      body,
      contentType: "application/json; charset=utf-8",
    });
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "test-ua/1.0", httpClient);
    const items = await client.getEventItems(1472);
    expect(items.length).toBe(1);
    expect(items[0]?.title).toBe("CALL TO ORDER");
  });

  it("getMattersOfBodies fetches matters filtered by body", async () => {
    const body = JSON.stringify([
      {
        MatterId: 6773,
        MatterBodyId: 138,
        MatterFile: "2026-4704",
        MatterTitle: "APPROVAL OF MINUTES",
        MatterTypeName: "Consent",
        MatterIntroDate: "2025-12-18T00:00:00",
      },
    ]);
    stub.setResponse({
      status: 200,
      body,
      contentType: "application/json; charset=utf-8",
    });
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "test-ua/1.0", httpClient);
    const matters = await client.getMattersOfBodies([138], "2026-11-01");
    expect(matters.length).toBe(1);
    expect(matters[0]?.title).toBe("APPROVAL OF MINUTES");
    expect(stub.recorded[0]?.path).toContain(
      "MatterLastModifiedUtc+ge+datetime%272026-11-01%27+or+MatterAgendaDate+ge+datetime%272026-11-01%27",
    );
  });

  it("getMattersOfBodies pages past the server's 1,000-row ceiling until a short page", async () => {

    const matter = (id: number): Record<string, unknown> => ({
      MatterId: id,
      MatterBodyId: 138,
      MatterFile: `2026-${String(id)}`,
      MatterTitle: `Matter ${String(id)}`,
      MatterTypeName: "Consent",
      MatterIntroDate: "2025-12-18T00:00:00",
    });
    const fullPage = Array.from({ length: LEGISTAR_PAGE_SIZE }, (_, i) => matter(i + 1));
    stub.queueResponses([
      { status: 200, body: JSON.stringify(fullPage), contentType: "application/json; charset=utf-8" },
      {
        status: 200,
        body: JSON.stringify([matter(LEGISTAR_PAGE_SIZE + 1)]),
        contentType: "application/json; charset=utf-8",
      },
    ]);
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "test-ua/1.0", httpClient);
    const matters = await client.getMattersOfBodies([138]);
    expect(matters.length).toBe(LEGISTAR_PAGE_SIZE + 1);
    expect(matters[0]?.matterId).toBe(1);
    expect(matters[LEGISTAR_PAGE_SIZE]?.matterId).toBe(LEGISTAR_PAGE_SIZE + 1);
    const pagePath = (skip: number): string => {
      const u = new URL(buildLegistarMattersOfBodiesUrl("ocsd", [138], skip));
      return u.pathname + u.search;
    };
    expect(stub.recorded.map((r) => r.path)).toEqual([pagePath(0), pagePath(LEGISTAR_PAGE_SIZE)]);
  });

  it("getMatterAttachments fetches per-matter attachments", async () => {
    const body = JSON.stringify([
      {
        MatterAttachmentId: 11234,
        MatterAttachmentName: "12-17-2025 Board of Directors Meeting Minutes",
        MatterAttachmentHyperlink: "https://ocsd.legistar1.com/ocsd/attachments/abc.pdf",
        MatterAttachmentIsHyperlink: false,
      },
    ]);
    stub.setResponse({
      status: 200,
      body,
      contentType: "application/json; charset=utf-8",
    });
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "test-ua/1.0", httpClient);
    const atts = await client.getMatterAttachments(6773);
    expect(atts.length).toBe(1);
    expect(atts[0]?.name).toContain("Meeting Minutes");
  });

  it("sends the canonical JSON Accept header + user-agent", async () => {
    stub.setResponse({
      status: 200,
      body: "[]",
      contentType: "application/json; charset=utf-8",
    });
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "watcher/1.0", httpClient);
    await client.getEventItems(1472);
    expect(stub.recorded.length).toBe(1);
    const first = stub.recorded[0];
    if (first === undefined) throw new Error("expected one recorded request");
    expect(first.headers["accept"]).toBe("application/json");
    expect(first.headers["user-agent"]).toBe("watcher/1.0");
  });

  it("throws on non-200 with a clear error message including the endpoint label", async () => {
    stub.setResponse({
      status: 500,
      body: "TargetInvocationException",
      contentType: "text/plain",
    });
    const httpClient = createRealHttpClient({
      middleware: [rewriteLegistarToStub(stub.url)],
    });
    const client = createRealLegistarClient("ocsd", "watcher/1.0", httpClient);
    await expect(client.getEvents([999])).rejects.toThrow(
      /legistar GET events fetch failed: HTTP 500/,
    );
  });
});

describe("operational constants", () => {
  it("LEGISTAR_BASE_URL is the canonical Granicus Web API host", () => {
    expect(LEGISTAR_BASE_URL).toBe("https://webapi.legistar.com");
  });

  // No LEGISTAR_*_TOP_DEFAULT constants — parser walks the full
  // archive on every poll and dedups via getKnownPlatformKeys.
  // The "no parser-side $top cap" rule is enforced workspace-wide
  // by watcher/tests/architecture/parser-no-time-caps.test.ts.
});
