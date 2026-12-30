/**
 * Public-portal publication policy: which registered categories a
 * stranger may read.
 *
 * EVERY GUARD BELOW COMES IN PAIRS, on purpose. A test that only asserts
 * "Irvine is still published" would pass just as happily with a private
 * research corpus on the public endpoint, and one that only asserts the
 * withholding would pass with an empty portal.
 *
 * What categories EXIST is guarded by repo-contracts'
 * `document-categories.test.ts`; what SEARCH does with the answer by
 * packages/search-query-parser's `portal-search-facets.test.ts`; the
 * agenda-arm rule by packages/civic-sources' `agenda-arm-policy.test.ts`. The
 * two cases that read only mcp-shared's jurisdiction lists (a stated basis to
 * publish, no jurisdiction both published and withheld) are mcp-shared's
 * `tests/architecture/portal-jurisdictions-policy.test.ts`.
 */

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
    // Every jurisdiction with a registered document category must be named
    // as published or withheld, and every published jurisdiction must hold
    // registered categories.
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
    // The jurisdiction guard above is not enough on its own. Bodies are the
    // unit onboarding operates on: `/onboard-source` adds a registry body, and
    // without this case that body would reach an unauthenticated search portal
    // without any decision being recorded anywhere.
    expect(
      findBodyClassificationFaults({
        bodies: REGISTERED_BODIES,
        published: PUBLISHED_BODIES,
        withheld: WITHHELD_BODIES,
      }),
    ).toEqual([]);
  });

  it("detects each way a body classification can be wrong", () => {
    // Proof of detection. The assertion above runs against a
    // registry that is currently correct, which says nothing about
    // whether the rule could see a violation — the same standard the
    // agenda-arm and publication-basis rules are held to here. Each
    // case is the REAL registry plus exactly one defect, so the
    // expected fault list is exact rather than filtered.

    // 1. UNCLASSIFIED — a new body onboarded into a published jurisdiction, in
    //    the exact shape it will next occur.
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

    // 2. NOT-REGISTERED — a stale list entry outliving its body. A
    //    plain "every registered body is classified" check cannot
    //    see this, because it only ever walks the registry.
    expect(
      findBodyClassificationFaults({
        bodies: REGISTERED_BODIES.filter(
          (b) => !(b.jurisdiction === "irvine" && b.body === "council"),
        ),
        published: PUBLISHED_BODIES,
        withheld: WITHHELD_BODIES,
      }),
    ).toEqual([{ body: "irvine.council", fault: "not-registered" }]);

    // 3. CLASSIFIED-TWICE — the policy contradicting itself. This
    //    cannot be produced from the real lists, which is precisely
    //    why they are parameters: an arm that can never run is an
    //    untested branch in a rule guarding an unauthenticated
    //    surface.
    //    The body sits in a PUBLISHED jurisdiction (Irvine), since a
    //    body under a withheld one is never classified at this level.
    expect(
      findBodyClassificationFaults({
        bodies: [{ jurisdiction: "irvine", body: "board" }],
        published: ["irvine.board"],
        withheld: [{ body: "irvine.board", reason: "contradictory fixture" }],
      }),
    ).toEqual([{ body: "irvine.board", fault: "classified-twice" }]);

    // 4. Bodies under a WITHHELD jurisdiction need no body-level
    //    decision and must not be reported — the jurisdiction
    //    already withholds everything beneath it. Reporting them
    //    would demand 39 pointless classifications and train people
    //    to bulk-add entries to clear a red test.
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

    // 5. And it does not simply report everything handed to it.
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
    // Asymmetry is inverted at this level ON PURPOSE, and the
    // rationale is in PUBLISHED_BODIES: a per-body publication basis
    // would be 51 formulaic sentences, which reads as compliance
    // while asserting nothing. A withheld body is the rare case, so
    // its reason is both affordable and the thing a future reader
    // actually needs — "why is this one body dark?".
    const thin = WITHHELD_BODIES.filter(
      (entry) => entry.reason.trim() !== entry.reason || entry.reason.length <= 40,
    );
    expect(thin).toEqual([]);
    expect(
      WITHHELD_BODIES.filter((entry) => !/^[a-z0-9-]+\.[a-z0-9-]+$/.test(entry.body)),
    ).toEqual([]);
  });

  it("denies an unclassified body rather than publishing it (deny by default)", () => {
    // Proof of detection, not just of current correctness. The
    // forcing test above fails the BUILD on an unclassified body;
    // this asserts what the predicate does in the window before
    // anyone notices — it must deny, so a missed classification
    // costs a red test and not a disclosure.
    //
    // An unregistered body inside a published jurisdiction. A rule on the
    // jurisdiction alone would return true here.
    expect(isPublicPortalCategory("irvine.retirement-board.agenda")).toBe(false);
    expect(isServablePortalCategory("irvine.retirement-board.agenda")).toBe(false);
    // Its jurisdiction is genuinely published — so the denial comes
    // from the body level and nothing else.
    expect(PUBLIC_PORTAL_JURISDICTIONS).toContain("irvine");
    expect(isPublicPortalCategory("irvine.council.agenda")).toBe(true);
  });

  it("withholds every body that does not hold its own agency's records", () => {
    // Reverse arm.
    //
    // `irvine.reference` holds documents that are not Irvine records at all,
    // such as other cities' budgets, some under composed titles beginning
    // "Irvine Council — ". Serving them would misstate their provenance.
    expect(isPublicPortalCategory("irvine.reference.external")).toBe(false);
    expect(isServablePortalCategory("irvine.reference.external")).toBe(false);
    // `irvine.sei` is withheld at BODY level only, so a second docType cannot
    // arrive published while the decision still reads "withheld".
    expect(PUBLIC_PORTAL_WITHHELD_CATEGORIES).not.toContain(
      "irvine.sei.form-700",
    );
    expect(isPublicPortalCategory("irvine.sei.form-700")).toBe(false);
    expect(isPublicPortalCategory("irvine.sei.summary")).toBe(false);
    // `irvine.energy` holds documents of the Orange County Power Authority.
    // OCPA has no jurisdiction classification and no publication basis, and
    // serving its records through an Irvine body slug would bypass the level-1
    // control instead of answering it.
    expect(isPublicPortalCategory("irvine.energy.analysis")).toBe(false);
    expect(isServablePortalCategory("irvine.energy.analysis")).toBe(false);
    // The jurisdiction stays published, so only the body arm can be
    // rejecting it — same shape as the two above.
    expect(PUBLIC_PORTAL_JURISDICTIONS).toContain("irvine");
    // Sibling bodies in the same jurisdiction are untouched — the
    // withholding is scoped to the body, not smeared over Irvine.
    expect(isPublicPortalCategory("irvine.council.agenda")).toBe(true);
    expect(isPublicPortalCategory("irvine.council.minutes")).toBe(true);
  });

  it("denies every slug shape that is not a full three-segment category", () => {
    // The predicate gates unauthenticated reads, so a value it
    // cannot fully classify must be denied rather than matched on a
    // prefix. Each case below exercises a distinct arm.
    //
    // No dot at all — a live legacy category value.
    expect(isPublicPortalCategory("general")).toBe(false);
    expect(isPublicPortalCategory("")).toBe(false);
    // Jurisdiction alone, and a published one, so only the shape
    // check can be rejecting it.
    expect(isPublicPortalCategory("irvine")).toBe(false);
    // Jurisdiction + body but no docType. The body prefix is genuinely
    // published, so nothing but the missing third segment stands against it.
    expect(PUBLISHED_BODIES).toContain("irvine.council");
    expect(isPublicPortalCategory("irvine.council")).toBe(false);
    // Unpublished jurisdiction, correctly shaped.
    expect(isPublicPortalCategory("research.psilocybin.pdf")).toBe(false);
    // Trailing dot: a body prefix of "irvine.council" with an empty
    // docType is still not a category.
    expect(isPublicPortalCategory("irvine.council.")).toBe(false);
  });

  it("PUBLISHES every classified-published body's categories", () => {
    // Positive arm. The body level can also silently stop serving the civic
    // record, so the relation is asserted in the publishing direction too:
    // every registered category whose body is published, and whose docType is
    // not individually withheld, must be servable.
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
    // And the body level did not quietly shrink the portal to
    // nothing — the bodies this fleet exists to serve are still on.
    expect(shouldServe).toContain("irvine.council.agenda");
    expect(shouldServe).toContain("costa-mesa.council.agenda");
    expect(shouldServe).toContain("mission-viejo.council.staff-report");
  });

  it("PUBLISHES the civic record — agendas, minutes, transcripts, attachments", () => {
    // Positive arm. The portal exists to serve these: a change that silently
    // stopped serving the Orange County city councils' public meeting
    // documents would be just as much a defect as one that over-served.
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
    // ...and each is a real registered slug, so a renamed body cannot
    // leave this arm passing against categories that no longer exist.
    const allowedSlugs: ReadonlySet<string> = new Set(Object.values(CategorySlug));
    expect(civic.filter((slug) => !allowedSlugs.has(slug))).toEqual([]);
  });

  it("WITHHOLDS the research corpus and the Drive-sourced memos (mig 389's class)", () => {
    // Negative arm — the failure this whole change exists to prevent.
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
    // Sandbox namespaces (tenant.<slug>.<docType>) are not registry
    // categories and must never reach a public surface. An unknown or
    // malformed value resolves the same way, because the predicate is
    // an allowlist rather than a blocklist.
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
    // A withheld entry naming an unregistered slug is a typo that
    // silently protects nothing; one naming a slug in an already-
    // withheld jurisdiction is dead weight that reads as load-bearing.
    for (const slug of PUBLIC_PORTAL_WITHHELD_CATEGORIES) {
      expect(Object.values(CategorySlug)).toContain(slug);
      expect(PUBLIC_PORTAL_JURISDICTIONS).toContain(slug.split(".")[0]);
    }
  });

  it("the allowlist is exactly the registered slugs that survive the predicate", () => {
    // Ties the value shipped to SQL (p_allowed_categories) to the
    // predicate the TS layer uses, so the two cannot drift into
    // disagreeing about what is public.
    expect([...PUBLIC_PORTAL_CATEGORY_SLUGS]).toEqual(
      Object.values(CategorySlug).filter(isPublicPortalCategory),
    );
    expect(PUBLIC_PORTAL_CATEGORY_SLUGS.length).toBeLessThan(
      Object.values(CategorySlug).length,
    );
  });
});
