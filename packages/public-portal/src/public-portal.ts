import { SCORECARD_FLOOR_DATE } from "@councilalerts/civic-sources";
import { CategorySlug } from "@councilalerts/shared";
import { PUBLIC_PORTAL_JURISDICTIONS } from "@councilalerts/shared";
import { isPublishedBody } from "./public-portal-bodies.js";

export const PUBLIC_PORTAL_WITHHELD_CATEGORIES: readonly string[] = [
  "irvine.council.memo",
];

export function isPublicPortalCategory(slug: string): boolean {
  if (PUBLIC_PORTAL_WITHHELD_CATEGORIES.includes(slug)) return false;

  const firstDot = slug.indexOf(".");
  if (firstDot === -1) return false;
  const jurisdiction = slug.slice(0, firstDot);
  if (!PUBLIC_PORTAL_JURISDICTIONS.includes(jurisdiction)) return false;
  const secondDot = slug.indexOf(".", firstDot + 1);

  if (secondDot === -1 || secondDot === slug.length - 1) return false;

  const bodyPrefix = slug.slice(0, secondDot);
  return isPublishedBody(bodyPrefix);
}

export function isServablePortalCategory(slug: string): boolean {
  return _SERVABLE_CATEGORIES.has(slug);
}

export function isWithinPublicPortalWindow(meetingDate: string | null): boolean {
  return meetingDate !== null && meetingDate >= SCORECARD_FLOOR_DATE;
}

export const PUBLIC_PORTAL_CATEGORY_SLUGS: readonly CategorySlug[] =
  Object.values(CategorySlug).filter(isPublicPortalCategory);

const _SERVABLE_CATEGORIES: ReadonlySet<string> = new Set<string>(
  PUBLIC_PORTAL_CATEGORY_SLUGS,
);
