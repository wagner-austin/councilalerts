import {
  describe,
  expect,
  it,
} from "vitest";
import { PUBLIC_PORTAL_CATEGORY_SLUGS } from "@councilalerts/public-portal";
import { SCORECARD_FLOOR_DATE } from "@councilalerts/public-portal";
import { PUBLISHED_JURISDICTIONS } from "@councilalerts/shared";
import type {
  PublicPoolCatalogCounts,
  PublicPoolCategoryCount,
  PublicPoolDistinctCount,
} from "../../src/archive-types.js";
import {
  buildPublicCatalog,
  handlePublicCatalog,
} from "../../src/public-search/catalog.js";
import {
  earlierDate,
  laterDate,
} from "../../src/public-search-types/catalog.js";
import {
  buildFakeHooks,
} from "./_harness.js";

const EMPTY: PublicPoolCatalogCounts = { categories: [], distinct: [] };

function count(
  category: string,
  documents: number,
  newest: string,
  ingested: string,
): PublicPoolCategoryCount {
  return {
    category,
    documents,
    oldestMeetingDate: SCORECARD_FLOOR_DATE,
    newestMeetingDate: newest,
    lastIngestedAt: ingested,
  };
}

function distinct(
  jurisdiction: string | null,
  body: string | null,
  documents: number,
): PublicPoolDistinctCount {
  return { jurisdiction, body, documents };
}

describe("buildPublicCatalog", () => {
  it("lists every published jurisdiction in registry order, with its basis", () => {
    const catalog = buildPublicCatalog(EMPTY, SCORECARD_FLOOR_DATE);
    expect(catalog.jurisdictions.map((j) => j.jurisdiction)).toStrictEqual(
      PUBLISHED_JURISDICTIONS.map((j) => j.jurisdiction),
    );
    const irvine = catalog.jurisdictions.find((j) => j.jurisdiction === "irvine");
    if (irvine === undefined) throw new Error("irvine missing from the catalog");
    expect(irvine.jurisdictionLabel).toBe("Irvine");
    expect(irvine.basis).toContain("Granicus");
  });

  it("lists every servable category, at zero when the pool holds nothing under it", () => {

    const catalog = buildPublicCatalog(EMPTY, SCORECARD_FLOOR_DATE);
    const listed = catalog.jurisdictions.flatMap((j) =>
      j.bodies.flatMap((b) => b.categories.map((c) => c.category)),
    );
    expect([...listed].sort()).toStrictEqual([...PUBLIC_PORTAL_CATEGORY_SLUGS].sort());
    expect(catalog.documents).toBe(0);
    for (const jurisdiction of catalog.jurisdictions) {
      expect(jurisdiction.documents).toBe(0);
      for (const body of jurisdiction.bodies) {
        expect(body.documents).toBe(0);
        expect(body.newestMeetingDate).toBeNull();
        expect(body.lastIngestedAt).toBeNull();
      }
    }
  });

  it("carries the reader's distinct totals at every level and the latest dates", () => {

    const catalog = buildPublicCatalog({
      categories: [
        count("irvine.council.agenda", 630, "2026-09-22", "2026-09-23T04:00:00Z"),
        count("irvine.council.attachment", 5, "2026-09-08", "2026-09-25T01:15:20Z"),
        count("irvine.council.minutes", 609, "2026-09-09", "2026-09-04T00:00:00Z"),
        count("irvine.council.staff-report", 3, "2026-09-08", "2026-09-25T01:15:20Z"),
        count("costa-mesa.council.agenda", 333, "2026-09-28", "2026-09-25T01:30:21Z"),
      ],
      distinct: [
        distinct(null, null, 1578),
        distinct("irvine", null, 1245),
        distinct("irvine", "council", 1245),
        distinct("costa-mesa", null, 333),
        distinct("costa-mesa", "council", 333),
      ],
    }, SCORECARD_FLOOR_DATE);
    const irvine = catalog.jurisdictions.find((j) => j.jurisdiction === "irvine");
    const council = irvine?.bodies.find((b) => b.body === "council");
    if (irvine === undefined || council === undefined) {
      throw new Error("irvine council missing from the catalog");
    }
    expect(council.bodyLabel).toBe("Council");
    expect(council.documents).toBe(1245);
    expect(council.newestMeetingDate).toBe("2026-09-22");
    expect(council.lastIngestedAt).toBe("2026-09-25T01:15:20Z");
    const minutes = council.categories.find((c) => c.docType === "minutes");
    expect(minutes?.documents).toBe(609);
    expect(minutes?.oldestMeetingDate).toBe(SCORECARD_FLOOR_DATE);
    expect(minutes?.newestMeetingDate).toBe("2026-09-09");
    expect(minutes?.docTypeLabel).toBe("Minutes");
    expect(council.categories.find((c) => c.docType === "staff-report")?.documents).toBe(3);

    expect(irvine.documents).toBe(1245);
    expect(catalog.documents).toBe(1578);
  });

  it("reads zero for a level the reader reported no total for", () => {

    const catalog = buildPublicCatalog({
      categories: [count("irvine.council.agenda", 333, "2026-09-28", "2026-09-25T01:30:21Z")],
      distinct: [distinct(null, null, 333)],
    }, SCORECARD_FLOOR_DATE);
    const irvine = catalog.jurisdictions.find((j) => j.jurisdiction === "irvine");
    expect(irvine?.documents).toBe(0);
    expect(irvine?.bodies.find((b) => b.body === "council")?.documents).toBe(0);
    expect(catalog.documents).toBe(333);
  });

  it("drops a count for a category the portal does not publish, whatever the pool says", () => {

    const catalog = buildPublicCatalog({
      categories: [
        count("irvine.council.memo", 38, "2026-01-01", "2026-01-01T00:00:00Z"),
        count("research.metabolomics.pdf", 540, "2026-01-01", "2026-01-01T00:00:00Z"),
        count("irvine.energy.analysis", 4, "2026-06-16", "2026-06-16T00:00:00Z"),
      ],
      distinct: [],
    }, SCORECARD_FLOOR_DATE);
    const listed = catalog.jurisdictions.flatMap((j) =>
      j.bodies.flatMap((b) => b.categories.map((c) => c.category)),
    );
    expect(listed).not.toContain("irvine.council.memo");
    expect(listed).not.toContain("research.metabolomics.pdf");
    expect(listed).not.toContain("irvine.energy.analysis");
    expect(catalog.documents).toBe(0);
  });

  it("gives every agency its kind and lists only the kinds that hold an agency, in display order", () => {

    const catalog = buildPublicCatalog(EMPTY, SCORECARD_FLOOR_DATE);

    expect(catalog.kinds).toStrictEqual([{ kind: "city", kindLabel: "Cities" }]);
    expect(catalog.kinds.map((k) => k.kind)).not.toContain("other-district");
    expect(catalog.kinds.map((k) => k.kind)).not.toContain("fire");
    const byJurisdiction = Object.fromEntries(
      catalog.jurisdictions.map((j) => [j.jurisdiction, j.kind]),
    );
    expect(byJurisdiction["irvine"]).toBe("city");
    expect(byJurisdiction["costa-mesa"]).toBe("city");
    const kinds = new Set(catalog.kinds.map((k) => k.kind));
    for (const jurisdiction of catalog.jurisdictions) {
      expect(kinds.has(jurisdiction.kind)).toBe(true);
    }
  });

  it("rolls each body's and each agency's oldest, newest and last-updated dates up from its categories", () => {
    const dated = (
      category: string,
      oldest: string,
      newest: string,
      ingested: string,
    ): PublicPoolCategoryCount => ({
      category,
      documents: 10,
      oldestMeetingDate: oldest,
      newestMeetingDate: newest,
      lastIngestedAt: ingested,
    });
    const catalog = buildPublicCatalog({
      categories: [
        dated("irvine.council.agenda", "2020-02-10", "2026-09-22", "2026-09-23T04:00:00Z"),
        dated("irvine.council.minutes", "2020-01-14", "2026-09-09", "2026-09-24T00:00:00Z"),
        dated("irvine.council.staff-report", "2021-05-01", "2026-09-25", "2026-09-20T00:00:00Z"),
      ],
      distinct: [],
    }, SCORECARD_FLOOR_DATE);
    const irvine = catalog.jurisdictions.find((j) => j.jurisdiction === "irvine");
    const council = irvine?.bodies.find((b) => b.body === "council");
    if (irvine === undefined || council === undefined) {
      throw new Error("irvine council missing from the catalog");
    }
    expect(council.oldestMeetingDate).toBe("2020-01-14");
    expect(council.newestMeetingDate).toBe("2026-09-25");
    expect(council.lastIngestedAt).toBe("2026-09-24T00:00:00Z");
    expect(irvine.oldestMeetingDate).toBe("2020-01-14");
    expect(irvine.newestMeetingDate).toBe("2026-09-25");
    expect(irvine.lastIngestedAt).toBe("2026-09-24T00:00:00Z");

    const missionViejo = catalog.jurisdictions.find((j) => j.jurisdiction === "mission-viejo");
    if (missionViejo === undefined) throw new Error("mission-viejo missing from the catalog");
    expect(missionViejo.oldestMeetingDate).toBeNull();
    expect(missionViejo.newestMeetingDate).toBeNull();
    expect(missionViejo.lastIngestedAt).toBeNull();
  });

  it("lists no body whose every category is withheld", () => {
    const catalog = buildPublicCatalog(EMPTY, SCORECARD_FLOOR_DATE);
    const irvine = catalog.jurisdictions.find((j) => j.jurisdiction === "irvine");
    const bodies = irvine?.bodies.map((b) => b.body) ?? [];
    expect(bodies).not.toContain("sei");
    expect(bodies).not.toContain("reference");
    expect(bodies).not.toContain("energy");

    expect(bodies).toStrictEqual(["council"]);
  });
});

describe("handlePublicCatalog", () => {
  it("asks the pool for exactly the published categories from the floor on, and states the floor", async () => {
    const { hooks, calls } = buildFakeHooks({
      catalog: {
        categories: [count("mission-viejo.council.agenda", 111, "2026-09-23", "2026-09-17T00:00:00Z")],
        distinct: [
          distinct(null, null, 111),
          distinct("mission-viejo", null, 111),
          distinct("mission-viejo", "council", 111),
        ],
      },
    });

    const catalog = await handlePublicCatalog(hooks);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.allowedCategories).toStrictEqual(PUBLIC_PORTAL_CATEGORY_SLUGS);

    expect(calls[0]?.floorDate).toBe("2020-01-01");
    expect(catalog.floorDate).toBe("2020-01-01");
    const missionViejo = catalog.jurisdictions.find((j) => j.jurisdiction === "mission-viejo");
    expect(missionViejo?.jurisdictionLabel).toBe("Mission Viejo");
    expect(missionViejo?.documents).toBe(111);
    expect(missionViejo?.bodies.find((b) => b.body === "council")?.documents).toBe(111);
    expect(catalog.documents).toBe(111);
  });
});

describe("laterDate", () => {
  it("returns the other date when one side is null", () => {
    expect(laterDate(null, "2026-01-01")).toBe("2026-01-01");
    expect(laterDate("2026-01-01", null)).toBe("2026-01-01");
  });

  it("returns null when both sides are null", () => {
    expect(laterDate(null, null)).toBeNull();
  });

  it("returns the later of two dates", () => {
    expect(laterDate("2026-01-01", "2026-09-22")).toBe("2026-09-22");
    expect(laterDate("2026-09-22", "2026-01-01")).toBe("2026-09-22");
  });
});

describe("earlierDate", () => {
  it("returns the other date when one side is null, and null when both are", () => {
    expect(earlierDate(null, "2026-01-01")).toBe("2026-01-01");
    expect(earlierDate("2026-01-01", null)).toBe("2026-01-01");
    expect(earlierDate(null, null)).toBeNull();
  });

  it("returns the earlier of two dates", () => {
    expect(earlierDate("2026-01-01", "2026-09-22")).toBe("2026-01-01");
    expect(earlierDate("2026-09-22", "2026-01-01")).toBe("2026-01-01");
  });
});
