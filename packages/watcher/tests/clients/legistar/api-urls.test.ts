import {
  describe,
  expect,
  it,
} from "vitest";
import { LEGISTAR_BASE_URL } from "../../../src/clients/legistar/types.js";
import {
  buildEventItemsUrl as buildLegistarEventItemsUrl,
  buildEventsUrl as buildLegistarEventsUrl,
  buildMatterAttachmentsUrl as buildLegistarMatterAttachmentsUrl,
  buildMattersOfBodiesUrl as buildLegistarMattersOfBodiesUrl,
} from "../../../src/clients/legistar/api-urls.js";

describe("URL builders", () => {
  it("buildLegistarEventItemsUrl URL-encodes the client slug (defensive)", () => {

    expect(buildLegistarEventItemsUrl("with space", 1472)).toBe(
      `${LEGISTAR_BASE_URL}/v1/with%20space/events/1472/eventitems`,
    );
  });

  it("buildLegistarEventsUrl emits the body filter, a total order and the server's page clause (no agenda-file clause)", () => {
    const u = buildLegistarEventsUrl("ocsd", [138], 2000);
    expect(u).toBe(
      `${LEGISTAR_BASE_URL}/v1/ocsd/events?$filter=EventBodyId+eq+138` +
        `&$orderby=EventDate+desc,EventId+desc&$top=1000&$skip=2000`,
    );
  });

  it("buildLegistarEventsUrl selects every body named, in one query the server orders", () => {
    expect(buildLegistarEventsUrl("huntingtonbeach", [138, 231], 0)).toBe(
      `${LEGISTAR_BASE_URL}/v1/huntingtonbeach/events?$filter=EventBodyId+eq+138+or+EventBodyId+eq+231` +
        `&$orderby=EventDate+desc,EventId+desc&$top=1000&$skip=0`,
    );
  });

  it("refuses to build an events or matters query over no body, which would list every body's rows", () => {
    expect(() => buildLegistarEventsUrl("ocsd", [], 0)).toThrow("EventBodyId filter needs at least one BodyId");
    expect(() => buildLegistarMattersOfBodiesUrl("ocsd", [], 0)).toThrow("MatterBodyId filter needs at least one BodyId");
  });

  it("buildLegistarEventsUrl NEVER re-grows the retired EventAgendaFile+ne+null filter", () => {

    expect(buildLegistarEventsUrl("ocsd", [138], 0)).not.toContain("EventAgendaFile");
  });

  it("buildLegistarEventItemsUrl composes /events/{id}/eventitems", () => {
    expect(buildLegistarEventItemsUrl("ocsd", 1472)).toBe(
      `${LEGISTAR_BASE_URL}/v1/ocsd/events/1472/eventitems`,
    );
  });

  it("buildLegistarMattersOfBodiesUrl composes one page of /matters with the body filter and a total order", () => {

    expect(buildLegistarMattersOfBodiesUrl("ocsd", [138], 0)).toBe(
      `${LEGISTAR_BASE_URL}/v1/ocsd/matters?$filter=MatterBodyId+eq+138` +
        `&$orderby=MatterIntroDate+desc,MatterId+desc&$top=1000&$skip=0`,
    );
    expect(buildLegistarMattersOfBodiesUrl("huntingtonbeach", [138, 231], 1000)).toBe(
      `${LEGISTAR_BASE_URL}/v1/huntingtonbeach/matters?$filter=MatterBodyId+eq+138+or+MatterBodyId+eq+231` +
        `&$orderby=MatterIntroDate+desc,MatterId+desc&$top=1000&$skip=1000`,
    );
  });

  it("buildLegistarMattersOfBodiesUrl appends a MatterLastModifiedUtc/MatterAgendaDate lower bound when sinceDate is given", () => {
    expect(buildLegistarMattersOfBodiesUrl("costamesa", [138], 0, "2026-11-01")).toBe(
      `${LEGISTAR_BASE_URL}/v1/costamesa/matters?$filter=MatterBodyId+eq+138` +
        `+and+(MatterLastModifiedUtc+ge+datetime'2026-11-01'+or+MatterAgendaDate+ge+datetime'2026-11-01')` +
        `&$orderby=MatterIntroDate+desc,MatterId+desc&$top=1000&$skip=0`,
    );
    expect(buildLegistarMattersOfBodiesUrl("huntingtonbeach", [138, 231], 0, "2026-11-01")).toBe(
      `${LEGISTAR_BASE_URL}/v1/huntingtonbeach/matters?$filter=(MatterBodyId+eq+138+or+MatterBodyId+eq+231)` +
        `+and+(MatterLastModifiedUtc+ge+datetime'2026-11-01'+or+MatterAgendaDate+ge+datetime'2026-11-01')` +
        `&$orderby=MatterIntroDate+desc,MatterId+desc&$top=1000&$skip=0`,
    );
  });

  it("buildLegistarMatterAttachmentsUrl composes /matters/{id}/attachments", () => {
    expect(buildLegistarMatterAttachmentsUrl("ocsd", 6773)).toBe(
      `${LEGISTAR_BASE_URL}/v1/ocsd/matters/6773/attachments`,
    );
  });
});
