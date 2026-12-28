import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRealGranicusClient } from "../../../src/clients/granicus/client.js";
import { createRealHttpClient } from "@councilalerts/shared";
import { type StubResponse, type StubServer, startStubServer } from "@councilalerts/shared";

const EVENT_PAGE = "/GeneratedAgendaViewer.php?event_id=292bf11b-bee2-4c73-99fc-610e8c9855ff";
const PDF = "/DocumentViewer.php?file=westminsterca_0d9b.pdf&view=1";

let stub: StubServer;

beforeEach(async () => {
  stub = await startStubServer();
});

afterEach(async () => {
  await stub.stop();
});

function redirectTo(location: string): StubResponse {
  return { status: 302, body: "", contentType: "text/html", headers: { location } };
}

async function landing(path: string): Promise<string> {
  const client = createRealGranicusClient(stub.url, "irvine", "irvine", 68, createRealHttpClient());
  return client.agendaLanding(`${stub.url}${path}`);
}

describe("GranicusClient.agendaLanding", () => {
  it("answers the page an agenda link redirects to, an event page or a PDF, requesting each once", async () => {
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        ["/AgendaViewer.php?view_id=68&clip_id=7354", redirectTo(EVENT_PAGE)],
        [EVENT_PAGE, { status: 200, body: "<html>agenda</html>", contentType: "text/html" }],
        ["/AgendaViewer.php?view_id=2&clip_id=743", redirectTo(PDF)],
        [PDF, { status: 200, body: "%PDF-1.4 agenda", contentType: "application/pdf" }],
      ]),
    );
    expect([
      await landing("/AgendaViewer.php?view_id=68&clip_id=7354"),
      await landing("/AgendaViewer.php?view_id=2&clip_id=743"),
    ]).toEqual([`${stub.url}${EVENT_PAGE}`, `${stub.url}${PDF}`]);
    expect(stub.recorded.map((request) => request.path)).toEqual([
      "/AgendaViewer.php?view_id=68&clip_id=7354",
      EVENT_PAGE,
      "/AgendaViewer.php?view_id=2&clip_id=743",
      PDF,
    ]);
  });

  it("answers an empty string for a link that does not open", async () => {
    stub.setResponsesByPath(
      new Map<string, StubResponse>([
        ["/AgendaViewer.php?view_id=68&clip_id=7455", { status: 404, body: "Not Found", contentType: "text/html" }],
      ]),
    );
    expect(await landing("/AgendaViewer.php?view_id=68&clip_id=7455")).toBe("");
  });

  it("answers the page of a link that answers with no body", async () => {
    stub.setResponsesByPath(new Map<string, StubResponse>([[EVENT_PAGE, { status: 204, body: "", contentType: "text/html" }]]));
    expect(await landing(EVENT_PAGE)).toBe(`${stub.url}${EVENT_PAGE}`);
  });
});
