import { describe, it, expect } from "vitest";
import { DOC_TYPE_TO_PATTERN, DOC_TYPE_VOCABULARY, parseSearchQuery } from "../../src/index.js";
import { PUBLIC_PORTAL_CATEGORY_SLUGS, isPublicPortalCategory, isServablePortalCategory } from "@councilalerts/public-portal";
import { CategorySlug } from "@councilalerts/shared";

describe("public portal — search facets track the publication allowlist", () => {
  it("offers a doc-type facet only when some published category carries it", () => {

    const unsatisfiable = [...DOC_TYPE_TO_PATTERN.entries()].filter(
      ([, pattern]) =>
        !PUBLIC_PORTAL_CATEGORY_SLUGS.some((slug) =>
          slug.endsWith(pattern.slice(1)),
        ),
    );
    expect(unsatisfiable).toEqual([]);
  });

  it("serves only registered categories, so search and pages cannot drift apart", () => {

    const unregisteredButPublishedJurisdiction = "gardengrove.code.municipal";
    const slugs: ReadonlySet<string> = new Set(Object.values(CategorySlug));
    expect(slugs.has(unregisteredButPublishedJurisdiction)).toBe(false);
    expect(isServablePortalCategory(unregisteredButPublishedJurisdiction)).toBe(
      false,
    );

    expect(isPublicPortalCategory(unregisteredButPublishedJurisdiction)).toBe(
      false,
    );

    const publishedBodyUnregisteredDocType = "irvine.council.invented-doctype";
    expect(slugs.has(publishedBodyUnregisteredDocType)).toBe(false);
    expect(isPublicPortalCategory(publishedBodyUnregisteredDocType)).toBe(true);
    expect(isServablePortalCategory(publishedBodyUnregisteredDocType)).toBe(
      false,
    );

    expect(
      PUBLIC_PORTAL_CATEGORY_SLUGS.filter(
        (slug) => !isServablePortalCategory(slug),
      ),
    ).toEqual([]);
    expect(
      Object.values(CategorySlug).filter(isServablePortalCategory),
    ).toEqual([...PUBLIC_PORTAL_CATEGORY_SLUGS]);
  });

  it("refuses to serve every withheld class, registered or not", () => {

    const denied = [
      "irvine.council.memo",
      "research.nursing-quality-improvement.pdf",
      "tech.rust.docs",
      "peer-research.misc.pdf",
      "tenant.operator.pdf",
      "gardengrove.code.ordinance",
      "general",
      "",
    ];
    expect(denied.filter(isServablePortalCategory)).toEqual([]);
  });

  it("withholds the memo facet exactly while the memo category is withheld", () => {

    expect(DOC_TYPE_VOCABULARY.map(([typed]) => typed)).toContain("memo");
    expect(isPublicPortalCategory("irvine.council.memo")).toBe(false);
    expect(DOC_TYPE_TO_PATTERN.has("memo")).toBe(false);
    expect(DOC_TYPE_TO_PATTERN.has("memos")).toBe(false);
  });

  it("searches a withheld doc-type's name as ordinary text instead of zeroing", () => {

    const bare = parseSearchQuery("memo");
    expect(bare.textForFts).toBe("memo");
    expect(bare.categoryPattern).toBe(undefined);

    const phrase = parseSearchQuery("sober living memo");
    expect(phrase.textForFts).toBe("sober living memo");
    expect(phrase.categoryPattern).toBe(undefined);
  });

  it("still lifts the doc-type facets the portal does publish", () => {

    const agenda = parseSearchQuery("irvine agenda");
    expect(agenda.categoryPattern).toBe("%.agenda");
    expect(agenda.jurisdiction).toBe("irvine");

    const staffReport = parseSearchQuery("staff report");
    expect(staffReport.categoryPattern).toBe("%.staff-report");
  });
});
