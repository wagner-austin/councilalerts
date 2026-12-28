import { expect, it } from "vitest";

import { buildCivicClerkEventMediaUrl } from "../../../src/clients/civicclerk/event-media-url.js";

it("addresses an event's recording record by its event id", () => {
  expect(buildCivicClerkEventMediaUrl("https://fountainvalleyca.api.civicclerk.com/v1", 181)).toBe(
    "https://fountainvalleyca.api.civicclerk.com/v1/EventsMedia/181",
  );
});
