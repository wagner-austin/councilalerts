import { describe, expect, it } from "vitest";

import { createRealOnBaseClient } from "../../../src/clients/onbase/factory.js";
import { createRealHttpClient } from "@councilalerts/shared";

import { UA } from "./_helpers.js";

describe("createRealOnBaseClient — Protocol surface", () => {
  it("returns a client whose platform discriminant is 'onbase'", () => {
    const client = createRealOnBaseClient(
      "https://records.example.gov",
      "irvine",
      UA,
      createRealHttpClient(),
    );
    expect(client.platform).toBe("onbase");
  });

  it("Object.keys returns the documented public method set", () => {
    const client = createRealOnBaseClient(
      "https://records.example.gov",
      "irvine",
      UA,
      createRealHttpClient(),
    );
    expect(Object.keys(client).sort()).toEqual([
      "advancedSearch",
      "city",
      "getAgendaHtml",
      "getAgendaItemDetail",
      "getAgendaPacket",
      "getSearchPageMeetings",
      "platform",
      "searchMeetingRows",
    ]);
  });
});
