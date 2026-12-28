import {
  describe,
  expect,
  it,
} from "vitest";
import { buildObpaDateWindows } from "../../../src/clients/onbase/date-windows.js";
import {
  createRealHttpClient,
  isRecord,
  type HttpClient,
} from "@councilalerts/shared";
import { OBPA_WINDOW_CONCURRENCY } from "../../../src/parsers/obpa-archive.js";
import { parseOnBaseObpa } from "../../../src/parsers/onbase-obpa.js";
import { OBPA_RESPONSE, obpaContext, stub, installObpaFixture } from "./_harness.js";

installObpaFixture();

describe("parseOnBaseObpa (stub server)", () => {
  it("emits one ParsedItem per dated OBPA hit and skips hits without parseable meetingDate", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify(OBPA_RESPONSE),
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
    expect(items).toHaveLength(2);
    const first = items[0];
    if (first === undefined) throw new Error("expected first item");

    expect(first.key).toBe(
      "obpa:162:FINANCE COMMISSION - MEETING: 4/2/1990 - ITEM #6",
    );

    expect(first.dedupKey).toBe(first.key);
    expect(first.title).toBe("FINANCE COMMISSION - MEETING: 4/2/1990 - ITEM #6");
    expect(first.url).toContain("enc-abc123");
    expect(first.url).toContain("ViewerMode=Native");
    expect(first.publishedAt).toBe("1990-04-02");
    expect(first.metadata["jurisdiction"]).toBe("irvine");
    expect(first.metadata["bodySlug"]).toBe("finance-commission");
    expect(first.metadata["meetingDate"]).toBe("1990-04-02");

    const keys = items.map((i) => i.key).sort();
    expect(keys).toEqual([
      "obpa:162:FINANCE COMMISSION - MEETING: 4/2/1990 - ITEM #6",
      "obpa:162:FINANCE COMMISSION - MEETING: 6/4/1990 - ITEM #AGENDA",
    ]);
  });

  it("sends agency keyword when agency is set", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 102,
        searchText: "zoning",
        jurisdiction: "irvine",
        bodySlug: "zoning-administrator",
        agency: "ZONING ADMINISTRATOR",
      },
      ctx,
    );
    expect(stub.recorded).toHaveLength(1);
    const req = stub.recorded[0];
    if (req === undefined) throw new Error("expected one request");
    const raw: unknown = JSON.parse(req.body);
    if (!isRecord(raw)) throw new Error("expected object");
    expect(raw["DocTypeID"]).toBe(102);
    const kw = raw["Keywords"];
    if (!Array.isArray(kw)) throw new Error("expected Keywords array");
    expect(kw).toHaveLength(4);
    const first = kw[0];
    if (!isRecord(first)) throw new Error("expected keyword object");
    expect(first["Value"]).toBe("ZONING ADMINISTRATOR");
  });

  it("sweeps every date window rather than one archive-wide query", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });

    await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 102,
        searchText: "zoning",
        jurisdiction: "irvine",
        bodySlug: "zoning-administrator",
      },
      obpaContext(1979),
    );

    expect(stub.recorded).toHaveLength(6);
    const froms = stub.recorded.map((r) => {
      const raw: unknown = JSON.parse(r.body);
      if (!isRecord(raw)) return "";
      const f = raw["FromDate"];
      return typeof f === "string" ? f : "";
    });

    expect(froms).toContain("1970-01-01T00:00:00.000Z");
    expect(froms).toContain("1978-01-01T00:00:00.000Z");
  });

  it("propagates the decoder error for a hit whose Name is not a string", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [{ ID: "enc-1", Name: 12345, Summary: "", Score: 1 }],
      }),
      contentType: "application/json",
    });

    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 102,
          searchText: "zoning",
          jurisdiction: "irvine",
          bodySlug: "zoning-administrator",
        },
        obpaContext(),
      ),
    ).rejects.toThrow(/Name/);
  });

  it("propagates the decoder error for a hit that is not an object", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: ["not-an-object"] }),
      contentType: "application/json",
    });

    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 102,
          searchText: "zoning",
          jurisdiction: "irvine",
          bodySlug: "zoning-administrator",
        },
        obpaContext(),
      ),
    ).rejects.toThrow(/must be an object/);
  });

  it("dedupes a hit returned by more than one window", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify({
        Data: [
          {
            ID: "enc-dup",
            Name: "ZA - MEETING: 7/25/2001 - ITEM #AGENDA",
            Summary: "",
            Score: 100,
          },
        ],
      }),
      contentType: "application/json",
    });

    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 102,
        searchText: "zoning",
        jurisdiction: "irvine",
        bodySlug: "zoning-administrator",
      },
      obpaContext(1975),
    );

    expect(stub.recorded.length).toBeGreaterThan(1);
    expect(items).toHaveLength(1);
  });

  it("sends empty keywords when agency is absent", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 162,
        searchText: "finance",
        jurisdiction: "irvine",
        bodySlug: "finance-commission",
      },
      ctx,
    );
    const req = stub.recorded[0];
    if (req === undefined) throw new Error("expected one request");
    const raw: unknown = JSON.parse(req.body);
    if (!isRecord(raw)) throw new Error("expected object");
    expect(raw["Keywords"]).toEqual([]);
  });

  it("throws on non-200 response", async () => {
    stub.setResponse({
      status: 500,
      body: JSON.stringify({ Message: "error" }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 162,
          searchText: "finance",
          jurisdiction: "irvine",
          bodySlug: "finance-commission",
        },
        ctx,
      ),
    ).rejects.toThrow(/FullTextSearch failed \(500\) for 1970-01-01T00:00:00\.000Z\.\.1971-12-31/);
  });

  it("throws on malformed JSON", async () => {
    stub.setResponse({
      status: 200,
      body: "not-json",
      contentType: "text/plain",
    });
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 162,
          searchText: "finance",
          jurisdiction: "irvine",
          bodySlug: "finance-commission",
        },
        ctx,
      ),
    ).rejects.toThrow(/not valid JSON/);
  });

  it("throws on non-object response", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify([1, 2]),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 162,
          searchText: "finance",
          jurisdiction: "irvine",
          bodySlug: "finance-commission",
        },
        ctx,
      ),
    ).rejects.toThrow(/must be an object/);
  });

  it("throws on non-array Data field", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: "not-array" }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 162,
          searchText: "finance",
          jurisdiction: "irvine",
          bodySlug: "finance-commission",
        },
        ctx,
      ),
    ).rejects.toThrow(/Data must be an array/);
  });

  it("throws on non-object hit entry", async () => {
    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: ["not-object"] }),
      contentType: "application/json",
    });
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa(
        {
          baseUrl: stub.url,
          docTypeId: 162,
          searchText: "finance",
          jurisdiction: "irvine",
          bodySlug: "finance-commission",
        },
        ctx,
      ),
    ).rejects.toThrow(/FullTextSearch\[0\] must be an object/);
  });

  it("bounds concurrent windows and preserves window order for dedup", async () => {

    stub.setResponse({
      status: 200,
      body: JSON.stringify({ Data: [] }),
      contentType: "application/json",
    });

    const firstFromDate = buildObpaDateWindows(1985)[0]?.fromDate;
    if (firstFromDate === undefined) throw new Error("expected at least one OBPA window");
    const realHttp = createRealHttpClient();
    let inFlight = 0;
    let peak = 0;
    const meteredHttp: HttpClient = {
      ...realHttp,
      post: async (url, options) => {
        const bodyText = typeof options.body === "string" ? options.body : "";
        const parsed: unknown = JSON.parse(bodyText);
        const fromDate =
          isRecord(parsed) && typeof parsed["FromDate"] === "string"
            ? parsed["FromDate"]
            : "";
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        const isFirst = fromDate === firstFromDate;
        const delayMs = isFirst ? 25 : 4;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        const res = await realHttp.post(url, options);
        inFlight -= 1;
        const hitId = isFirst ? "enc-first-window" : "enc-later-window";
        return {
          ...res,
          body: JSON.stringify({
            Data: [
              {
                ID: hitId,
                Name: "ZA - MEETING: 7/25/2001 - ITEM #AGENDA",
                Summary: "",
                Score: 100,
              },
            ],
          }),
        };
      },
    };

    const items = await parseOnBaseObpa(
      {
        baseUrl: stub.url,
        docTypeId: 102,
        searchText: "zoning",
        jurisdiction: "irvine",
        bodySlug: "zoning-administrator",
      },
      obpaContext(1985, meteredHttp),
    );

    expect(peak).toBe(OBPA_WINDOW_CONCURRENCY);
    expect(items).toHaveLength(1);
    expect(items[0]?.url).toContain("enc-first-window");
  });

  it("rejects missing required config fields", async () => {
    const ctx = obpaContext();
    await expect(
      parseOnBaseObpa({ baseUrl: stub.url }, ctx),
    ).rejects.toThrow(/sourceConfig\.docTypeId/);
  });
});
