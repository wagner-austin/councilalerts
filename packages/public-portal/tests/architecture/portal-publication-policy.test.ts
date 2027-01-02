import { describe, it, expect } from "vitest";
import {
  PUBLIC_PORTAL_CATEGORY_SLUGS,
  PUBLIC_PORTAL_WITHHELD_CATEGORIES,
  isPublicPortalCategory,
  isServablePortalCategory,
} from "../../src/index.js";
import {
  CategorySlug,
  PUBLIC_PORTAL_JURISDICTIONS,
} from "@councilalerts/shared";
import {
  PUBLISHED_BODIES,
  WITHHELD_BODIES,
  findBodyClassificationFaults,
  type ClassifiableBody,
} from "../../src/public-portal-bodies.js";

function registeredBodiesFromSlugs(): readonly ClassifiableBody[] {
  const seen = new Map<string, ClassifiableBody>();
  for (const slug of Object.values(CategorySlug)) {
    const firstDot = slug.indexOf(".");
    const secondDot = slug.indexOf(".", firstDot + 1);
    const key = slug.slice(0, secondDot);
    if (!seen.has(key)) {
      seen.set(key, {
        jurisdiction: slug.slice(0, firstDot),
        body: slug.slice(firstDot + 1, secondDot),
      });
    }
  }
  return [...seen.values()];
}

const REGISTERED_BODIES = registeredBodiesFromSlugs();

describe("public portal — publication policy is deny-by-default", () => {
  it("classifies every category jurisdiction exactly once (the forcing function)", () => {
    const categoryJurisdictions = [
      ...new Set(REGISTERED_BODIES.map((b) => b.jurisdiction)),
    ].sort();
    const classified = new Set([
      ...PUBLIC_PORTAL_JURISDICTIONS,
    ]);
    expect(categoryJurisdictions.filter((j) => !classified.has(j))).toEqual([]);
    expect(
      PUBLIC_PORTAL_JURISDICTIONS.filter((j) => !categoryJurisdictions.includes(j)),
    ).toEqual([]);
  });

  it("classifies every body of a published jurisdiction exactly once", () => {
    expect(
      findBodyClassificationFaults({
        bodies: REGISTERED_BODIES,
        published: PUBLISHED_BODIES,
        withheld: WITHHELD_BODIES,
      }),
    ).toEqual([]);
  });

  it("detects each way a body classification can be wrong", () => {
    expect(
      findBodyClassificationFaults({
        bodies: [
          ...REGISTERED_BODIES,
          { jurisdiction: "irvine", body: "retirement-board" },
        ],
        published: PUBLISHED_BODIES,
        withheld: WITHHELD_BODIES,
      }),
    ).toEqual([{ body: "irvine.retirement-board", fault: "unclassified" }]);

    expect(
      findBodyClassificationFaults({
        bodies: REGISTERED_BODIES.filter(
          (b) => !(b.jurisdiction === "irvine" && b.body === "council"),
        ),
        published: PUBLISHED_BODIES,
        withheld: WITHHELD_BODIES,
      }),
    ).toEqual([{ body: "irvine.council", fault: "not-registered" }]);

    expect(
      findBodyClassificationFaults({
        bodies: [{ jurisdiction: "irvine", body: "board" }],
        published: ["irvine.board"],
        withheld: [{ body: "irvine.board", reason: "contradictory fixture" }],
      }),
    ).toEqual([{ body: "irvine.board", fault: "classified-twice" }]);

    expect(
      findBodyClassificationFaults({
        bodies: [
          ...REGISTERED_BODIES,
          { jurisdiction: "research", body: "newly-added-topic" },
        ],
        published: PUBLISHED_BODIES,
        withheld: WITHHELD_BODIES,
      }),
    ).toEqual([]);

    expect(
      findBodyClassificationFaults({
        bodies: [{ jurisdiction: "irvine", body: "board" }],
        published: ["irvine.board"],
        withheld: [],
      }),
    ).toEqual([]);
  });

  it("never lists a body as both published and withheld", () => {
    const withheld = WITHHELD_BODIES.map((entry) => entry.body);
    expect(PUBLISHED_BODIES.filter((b) => withheld.includes(b))).toEqual([]);
    expect(new Set(PUBLISHED_BODIES).size).toBe(PUBLISHED_BODIES.length);
    expect(new Set(withheld).size).toBe(withheld.length);
  });

  it("makes a withheld body say why, since it is the anomaly", () => {
    const thin = WITHHELD_BODIES.filter(
      (entry) => entry.reason.trim() !== entry.reason || entry.reason.length <= 40,
    );
    expect(thin).toEqual([]);
    expect(
      WITHHELD_BODIES.filter((entry) => !/^[a-z0-9-]+\.[a-z0-9-]+$/.test(entry.body)),
    ).toEqual([]);
  });

  it("denies an unclassified body rather than publishing it (deny by default)", () => {
    expect(isPublicPortalCategory("irvine.retirement-board.agenda")).toBe(false);
    expect(isServablePortalCategory("irvine.retirement-board.agenda")).toBe(false);
    expect(PUBLIC_PORTAL_JURISDICTIONS).toContain("irvine");
    expect(isPublicPortalCategory("irvine.council.agenda")).toBe(true);
  });

  it("withholds every body that does not hold its own agency's records", () => {
    expect(isPublicPortalCategory("irvine.reference.external")).toBe(false);
    expect(isServablePortalCategory("irvine.reference.external")).toBe(false);
    expect(PUBLIC_PORTAL_WITHHELD_CATEGORIES).not.toContain(
      "irvine.sei.form-700",
    );
    expect(isPublicPortalCategory("irvine.sei.form-700")).toBe(false);
    expect(isPublicPortalCategory("irvine.sei.summary")).toBe(false);
    expect(isPublicPortalCategory("irvine.energy.analysis")).toBe(false);
    expect(isServablePortalCategory("irvine.energy.analysis")).toBe(false);
    expect(PUBLIC_PORTAL_JURISDICTIONS).toContain("irvine");
    expect(isPublicPortalCategory("irvine.council.agenda")).toBe(true);
    expect(isPublicPortalCategory("irvine.council.minutes")).toBe(true);
  });

  it("denies every slug shape that is not a full three-segment category", () => {
    expect(isPublicPortalCategory("general")).toBe(false);
    expect(isPublicPortalCategory("")).toBe(false);
    expect(isPublicPortalCategory("irvine")).toBe(false);
    expect(PUBLISHED_BODIES).toContain("irvine.council");
    expect(isPublicPortalCategory("irvine.council")).toBe(false);
    expect(isPublicPortalCategory("research.psilocybin.pdf")).toBe(false);
    expect(isPublicPortalCategory("irvine.council.")).toBe(false);
  });

  it("PUBLISHES every classified-published body's categories", () => {
    const shouldServe = Object.values(CategorySlug).filter((slug) => {
      const secondDot = slug.indexOf(".", slug.indexOf(".") + 1);
      return (
        PUBLISHED_BODIES.includes(slug.slice(0, secondDot)) &&
        !PUBLIC_PORTAL_WITHHELD_CATEGORIES.includes(slug)
      );
    });
    expect(shouldServe.filter((slug) => !isServablePortalCategory(slug))).toEqual(
      [],
    );
    expect(shouldServe).toContain("irvine.council.agenda");
    expect(shouldServe).toContain("costa-mesa.council.agenda");
    expect(shouldServe).toContain("mission-viejo.council.staff-report");
  });

  it("PUBLISHES the civic record — agendas, minutes, transcripts, attachments", () => {
    const civic = [
      "irvine.council.agenda",
      "irvine.council.minutes",
      "irvine.council.transcript",
      "irvine.council.attachment",
      "gardengrove.council.minutes",
      "costa-mesa.council.agenda",
      "costa-mesa.council.staff-report",
      "mission-viejo.council.attachment",
    ];
    expect(civic.filter((slug) => !isPublicPortalCategory(slug))).toEqual([]);
    const allowedSlugs: ReadonlySet<string> = new Set(Object.values(CategorySlug));
    expect(civic.filter((slug) => !allowedSlugs.has(slug))).toEqual([]);
  });

  it("WITHHOLDS the research corpus and the Drive-sourced memos (mig 389's class)", () => {
    const withheld = [
      "research.metabolomics.pdf",
      "research.psilocybin.pdf",
      "research.formal-semantics-of-modification.pdf",
      "research.nursing-quality-improvement.pdf",
      "research.mass-surveillance-and-civil-liberties.pdf",
      "peer-research.misc.pdf",
      "tech.reference.pdf",
      "irvine.council.memo",
    ];
    expect(withheld.filter((slug) => isPublicPortalCategory(slug))).toEqual([]);
  });

  it("withholds a per-tenant sandbox slug and any unrecognised value", () => {
    const notPublished = [
      "tenant.operator.pdf",
      "tenant.frankie.notes",
      "general",
      "",
      "..",
    ];
    expect(notPublished.filter((slug) => isPublicPortalCategory(slug))).toEqual(
      [],
    );
  });

  it("every individually-withheld category is a real slug in a published jurisdiction", () => {
    for (const slug of PUBLIC_PORTAL_WITHHELD_CATEGORIES) {
      expect(Object.values(CategorySlug)).toContain(slug);
      expect(PUBLIC_PORTAL_JURISDICTIONS).toContain(slug.split(".")[0]);
    }
  });

  it("the allowlist is exactly the registered slugs that survive the predicate", () => {
    expect([...PUBLIC_PORTAL_CATEGORY_SLUGS]).toEqual(
      Object.values(CategorySlug).filter(isPublicPortalCategory),
    );
    expect(PUBLIC_PORTAL_CATEGORY_SLUGS.length).toBeLessThan(
      Object.values(CategorySlug).length,
    );
  });
});
