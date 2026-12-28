import { PUBLIC_PORTAL_JURISDICTIONS } from "@councilalerts/shared";

export interface WithheldBody {
  readonly body: string;
  readonly reason: string;
}

export const PUBLISHED_BODIES: readonly string[] = [
  "aliso-viejo.council",
  "anaheim.council",
  "brea.council",
  "buena-park.council",
  "city-of-orange.council",
  "costa-mesa.council",
  "cypress.council",
  "dana-point.council",
  "fountain-valley.council",
  "fullerton.council",
  "gardengrove.council",
  "huntington-beach.council",
  "irvine.council",
  "la-habra.council",
  "la-palma.council",
  "laguna-beach.council",
  "laguna-hills.council",
  "laguna-niguel.council",
  "laguna-woods.council",
  "lake-forest.council",
  "los-alamitos.council",
  "mission-viejo.council",
  "newport-beach.council",
  "placentia.council",
  "rancho-santa-margarita.council",
  "san-clemente.council",
  "san-juan-capistrano.council",
  "santa-ana.council",
  "seal-beach.council",
  "stanton.council",
  "tustin.council",
  "villa-park.council",
  "westminster.council",
  "yorba-linda.council",
];

export const WITHHELD_BODIES: readonly WithheldBody[] = [];

const _PUBLISHED_BODIES: ReadonlySet<string> = new Set(PUBLISHED_BODIES);
const _WITHHELD_BODIES: ReadonlySet<string> = new Set(
  WITHHELD_BODIES.map((entry) => entry.body),
);

export function isPublishedBody(bodyPrefix: string): boolean {
  if (_WITHHELD_BODIES.has(bodyPrefix)) return false;
  return _PUBLISHED_BODIES.has(bodyPrefix);
}

export interface ClassifiableBody {
  readonly jurisdiction: string;
  readonly body: string;
}

export interface BodyClassificationFault {
  readonly body: string;
  readonly fault: "unclassified" | "classified-twice" | "not-registered";
}

export function findBodyClassificationFaults(args: {
  readonly bodies: readonly ClassifiableBody[];
  readonly published: readonly string[];
  readonly withheld: readonly WithheldBody[];
}): readonly BodyClassificationFault[] {
  const publishedSet = new Set(args.published);
  const withheldSet = new Set(args.withheld.map((entry) => entry.body));
  const faults: BodyClassificationFault[] = [];
  const registered = new Set<string>();
  for (const entry of args.bodies) {
    if (!PUBLIC_PORTAL_JURISDICTIONS.includes(entry.jurisdiction)) continue;
    const slug = `${entry.jurisdiction}.${entry.body}`;
    registered.add(slug);
    const isPublished = publishedSet.has(slug);
    const isWithheld = withheldSet.has(slug);
    if (isPublished && isWithheld) {
      faults.push({ body: slug, fault: "classified-twice" });
    } else if (!isPublished && !isWithheld) {
      faults.push({ body: slug, fault: "unclassified" });
    }
  }
  for (const slug of new Set([...publishedSet, ...withheldSet])) {
    if (!registered.has(slug)) {
      faults.push({ body: slug, fault: "not-registered" });
    }
  }
  return faults;
}
