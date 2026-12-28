import {
  describe,
  expect,
  it,
} from "vitest";
import {
  parseOnBaseObpa,
} from "../../../src/parsers/onbase-obpa.js";
import {
  OBPA_MINUTES_RESPONSE,
  obpaContext,
  stub,
} from "./_harness.js";

import { installObpaFixture } from "./_harness.js";

installObpaFixture();

describe("parseOnBaseObpa (stub server)", () => {
  it("emits ordinance items with ordinanceNumber metadata when Name matches ORDINANCE #N pattern", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [
          {
            ID: "enc-ord1",
            Name: "ORDINANCE #92-03",
            Summary: "CITY COUNCIL ORDINANCE NO 92 03 AN ORDINANCE OF THE CITY COUNCIL OF ",
            Score: 100,
          },
          {
            ID: "enc-ord2",
            Name: "ORDINANCE #96",
            Summary: "",
            Score: 90,
          },
          {
            ID: "enc-ord3",
            Name: "ORDINANCE # 03-21",
            Summary: "AN ORDINANCE",
            Score: 80,
          },
        ],
      }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 229,
        searchText: "ordinance",
        jurisdiction: "irvine",
        bodySlug: "council",
      },
      ctx,
    );
    expect(items).toHaveLength(3);
    const first = items[0];
    if (first === undefined) throw new Error("expected first ordinance");
    expect(first.key).toBe("obpa:229:ORDINANCE #92-03");
    expect(first.publishedAt).toBe("");
    expect(first.metadata["ordinanceNumber"]).toBe("92-03");
    expect(first.metadata["title"]).toBe(
      "CITY COUNCIL ORDINANCE NO 92 03 AN ORDINANCE OF THE CITY COUNCIL OF ",
    );
    expect(first.metadata["meetingDate"]).toBe(undefined);
    const second = items[1];
    if (second === undefined) throw new Error("expected second ordinance");
    expect(second.metadata["ordinanceNumber"]).toBe("96");
    expect(second.metadata["title"]).toBe(undefined);
    const third = items[2];
    if (third === undefined) throw new Error("expected third ordinance");
    expect(third.metadata["ordinanceNumber"]).toBe("03-21");
  });

  it("fails the run on a hit without a Summary rather than emitting it untitled", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [{ ID: "enc-no-summary", Name: "ORDINANCE #99-04", Score: 80 }],
      }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 229,
          searchText: "ordinance",
          jurisdiction: "irvine",
          bodySlug: "council",
        },
        ctx,
      ),
    ).rejects.toThrow(/FullTextSearch\[0\]\.Summary/);
  });

  it("emits ParsedItem for the bare ``MEETING DATE: M/D/YYYY`` shape (minutes doc types)", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify(OBPA_MINUTES_RESPONSE),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 227,
        searchText: "planning",
        jurisdiction: "irvine",
        bodySlug: "planning-commission",
      },
      ctx,
    );
    expect(items).toHaveLength(3);
    const first = items[0];
    if (first === undefined) throw new Error("expected first item");
    expect(first.key).toBe("obpa:227:MEETING DATE: 10/15/1998");
    expect(first.title).toBe("MEETING DATE: 10/15/1998");
    expect(first.publishedAt).toBe("1998-10-15");
    expect(first.metadata["meetingDate"]).toBe("1998-10-15");
    expect(first.metadata["jurisdiction"]).toBe("irvine");
    expect(first.metadata["bodySlug"]).toBe("planning-commission");
    const second = items[1];
    if (second === undefined) throw new Error("expected second item");
    expect(second.publishedAt).toBe("2006-05-18");
    expect(second.metadata["meetingDate"]).toBe("2006-05-18");
    const third = items[2];
    if (third === undefined) throw new Error("expected third item");
    expect(third.publishedAt).toBe("1998-12-03");
    expect(third.metadata["meetingDate"]).toBe("1998-12-03");
  });

  it("skips items whose Name matches neither MEETING nor ORDINANCE patterns", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [
          { ID: "enc-orphan", Name: "RESOLUTION OF SOMETHING UNDATED", Summary: "", Score: 100 },
        ],
      }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 229,
        searchText: "resolution",
        jurisdiction: "irvine",
        bodySlug: "council",
      },
      ctx,
    );
    expect(items).toHaveLength(0);
  });

  it("returns empty array for zero hits", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 162,
        searchText: "finance",
        jurisdiction: "irvine",
        bodySlug: "finance-commission",
      },
      ctx,
    );
    expect(items).toHaveLength(0);
  });

  it("emits a rotation-stable key: the same document under a rotated handle yields the same seen key", async () => {

    const nameA = "MEETING DATE: 10/15/1998";
    async function parseWith(handle: string): Promise<string> {
      stub.setResponse({
        status: 200,
        body: JSON.stringify({
          Data: [{ ID: handle, Name: nameA, Summary: "", Score: 100 }],
        }),
        contentType: "application/json",
      });
      const ctx = obpaContext();
      const items = await parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 227,
          searchText: "planning",
          jurisdiction: "irvine",
          bodySlug: "planning-commission",
        },
        ctx,
      );
      const only = items[0];
      if (only === undefined) throw new Error("expected one item");

      expect(only.url).toContain(handle);

      expect(only.url).not.toContain("obpa:");
      return only.key;
    }

    const keyPoll1 = await parseWith("enc-handle-session-1");
    const keyPoll2 = await parseWith("enc-handle-session-2");
    expect(keyPoll1).toBe("obpa:227:MEETING DATE: 10/15/1998");
    expect(keyPoll2).toBe(keyPoll1);
  });

  it("stamps dedupKey equal to the stable key on ordinance items too", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [{ ID: "enc-ord-x", Name: "ORDINANCE #05-11", Summary: "", Score: 100 }],
      }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 229,
        searchText: "ordinance",
        jurisdiction: "irvine",
        bodySlug: "council",
      },
      ctx,
    );
    const first = items[0];
    if (first === undefined) throw new Error("expected ordinance item");
    expect(first.key).toBe("obpa:229:ORDINANCE #05-11");
    expect(first.dedupKey).toBe(first.key);
  });
});
