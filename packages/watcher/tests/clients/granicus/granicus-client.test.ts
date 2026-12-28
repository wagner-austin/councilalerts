import { buildGranicusHost } from "@councilalerts/civic-sources";
import { createRealHttpClient } from "@councilalerts/shared";
import { describe, expect, it } from "vitest";

import { createRealGranicusClient } from "../../../src/clients/granicus/client.js";

describe("granicus-client — createRealGranicusClient discriminant", () => {
  it("returns a client carrying the platform discriminant + city + subdomain + viewId", () => {
    const client = createRealGranicusClient(
      buildGranicusHost("irvine"),
      "irvine",
      "irvine",
      68,
      createRealHttpClient(),
    );
    expect(client.platform).toBe("granicus");
    expect(client.city).toBe("irvine");
    expect(client.granicusSubdomain).toBe("irvine");
    expect(client.viewId).toBe(68);
  });

  it("respects independent city + subdomain (oc-san on ocsd case)", () => {

    const client = createRealGranicusClient(
      buildGranicusHost("ocsd"),
      "oc-san",
      "ocsd",
      5,
      createRealHttpClient(),
    );
    expect(client.platform).toBe("granicus");
    expect(client.city).toBe("oc-san");
    expect(client.granicusSubdomain).toBe("ocsd");
    expect(client.viewId).toBe(5);
  });

  it("exposes exactly the documented GranicusClient surface (regression guard against silent surface drift)", () => {

    const client = createRealGranicusClient(
      buildGranicusHost("irvine"),
      "irvine",
      "irvine",
      68,
      createRealHttpClient(),
    );
    expect(Object.keys(client).sort()).toEqual([
      "agendaLanding",
      "city",
      "fetchAgendaItems",
      "fetchClipOnlyAgenda",
      "fetchMeetings",
      "granicusSubdomain",
      "platform",
      "resolveAgendaItems",
      "resolveEventIdFromClip",
      "resolveOnBaseHostedAgenda",
      "resolveQuestysHostedAgenda",
      "splitMinutesReport",
      "videoUrl",
      "viewId",
    ]);
  });

  it("videoUrl is a pure URL builder bound to the client's viewId + production subdomain (not the stub baseUrl)", () => {

    const client = createRealGranicusClient(
      "http://127.0.0.1:9999",
      "irvine",
      "irvine",
      68,
      createRealHttpClient(),
    );
    expect(client.videoUrl("7359")).toBe(
      "https://irvine.granicus.com/player/clip/7359?view_id=68",
    );
    expect(client.videoUrl(null)).toBe(null);
  });
});
