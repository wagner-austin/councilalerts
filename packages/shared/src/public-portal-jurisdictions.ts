import { AgencyKind } from "./public-portal-kinds.js";

export interface PublishedJurisdiction {
  readonly jurisdiction: string;
  readonly kind: AgencyKind;
  readonly basis: string;
}

export const PUBLISHED_JURISDICTIONS: readonly PublishedJurisdiction[] = [
  {
    jurisdiction: "aliso-viejo",
    kind: AgencyKind.City,
    basis: "Aliso Viejo publishes its council records through Granicus (alisoviejoca.granicus.com).",
  },
  {
    jurisdiction: "anaheim",
    kind: AgencyKind.City,
    basis: "Anaheim publishes its council records through Granicus (anaheim.granicus.com).",
  },
  {
    jurisdiction: "brea",
    kind: AgencyKind.City,
    basis: "Brea publishes its council records through AgendaLink and Laserfiche.",
  },
  {
    jurisdiction: "buena-park",
    kind: AgencyKind.City,
    basis: "Buena Park publishes its council records through AgendaLink and Laserfiche.",
  },
  {
    jurisdiction: "city-of-orange",
    kind: AgencyKind.City,
    basis: "City of Orange publishes its council records through Legistar (cityoforange.legistar.com).",
  },
  {
    jurisdiction: "costa-mesa",
    kind: AgencyKind.City,
    basis: "Costa Mesa publishes its council records through Granicus (costamesa.granicus.com).",
  },
  {
    jurisdiction: "cypress",
    kind: AgencyKind.City,
    basis: "Cypress publishes its council records through Destiny AgendaQuick.",
  },
  {
    jurisdiction: "dana-point",
    kind: AgencyKind.City,
    basis: "Dana Point publishes its council records through Laserfiche.",
  },
  {
    jurisdiction: "fountain-valley",
    kind: AgencyKind.City,
    basis: "Fountain Valley publishes its council records through CivicClerk.",
  },
  {
    jurisdiction: "fullerton",
    kind: AgencyKind.City,
    basis: "Fullerton publishes its council records through Granicus (fullerton.granicus.com).",
  },
  {
    jurisdiction: "gardengrove",
    kind: AgencyKind.City,
    basis: "Garden Grove publishes its council records through Provox iCompass.",
  },
  {
    jurisdiction: "huntington-beach",
    kind: AgencyKind.City,
    basis: "Huntington Beach publishes its council records through Legistar (huntingtonbeach.legistar.com).",
  },
  {
    jurisdiction: "irvine",
    kind: AgencyKind.City,
    basis: "Irvine publishes its council records through Granicus (irvine.granicus.com).",
  },
  {
    jurisdiction: "la-habra",
    kind: AgencyKind.City,
    basis: "La Habra publishes its council records through AgendaCenter and Destiny.",
  },
  {
    jurisdiction: "la-palma",
    kind: AgencyKind.City,
    basis: "La Palma publishes its council records through AgendaCenter.",
  },
  {
    jurisdiction: "laguna-beach",
    kind: AgencyKind.City,
    basis: "Laguna Beach publishes its council records through Granicus.",
  },
  {
    jurisdiction: "laguna-hills",
    kind: AgencyKind.City,
    basis: "Laguna Hills publishes its council records through Laserfiche.",
  },
  {
    jurisdiction: "laguna-niguel",
    kind: AgencyKind.City,
    basis: "Laguna Niguel publishes its council records through AgendaCenter and Laserfiche.",
  },
  {
    jurisdiction: "laguna-woods",
    kind: AgencyKind.City,
    basis: "Laguna Woods publishes its council records through WordPress year pages.",
  },
  {
    jurisdiction: "lake-forest",
    kind: AgencyKind.City,
    basis: "Lake Forest publishes its council records through Granicus.",
  },
  {
    jurisdiction: "los-alamitos",
    kind: AgencyKind.City,
    basis: "Los Alamitos publishes its council records through AgendaCenter.",
  },
  {
    jurisdiction: "mission-viejo",
    kind: AgencyKind.City,
    basis: "Mission Viejo publishes its council records through Granicus.",
  },
  {
    jurisdiction: "newport-beach",
    kind: AgencyKind.City,
    basis: "Newport Beach publishes its council records through Legistar and OnBase.",
  },
  {
    jurisdiction: "placentia",
    kind: AgencyKind.City,
    basis: "Placentia publishes its council records through AgendaCenter.",
  },
  {
    jurisdiction: "rancho-santa-margarita",
    kind: AgencyKind.City,
    basis: "Rancho Santa Margarita publishes its council records through Granicus.",
  },
  {
    jurisdiction: "san-clemente",
    kind: AgencyKind.City,
    basis: "San Clemente publishes its council records through Granicus and GovAccess.",
  },
  {
    jurisdiction: "san-juan-capistrano",
    kind: AgencyKind.City,
    basis: "San Juan Capistrano publishes its council records through Granicus.",
  },
  {
    jurisdiction: "santa-ana",
    kind: AgencyKind.City,
    basis: "Santa Ana publishes its council records through PrimeGov.",
  },
  {
    jurisdiction: "seal-beach",
    kind: AgencyKind.City,
    basis: "Seal Beach publishes its council records through PrimeGov.",
  },
  {
    jurisdiction: "stanton",
    kind: AgencyKind.City,
    basis: "Stanton publishes its council records through Revize.",
  },
  {
    jurisdiction: "tustin",
    kind: AgencyKind.City,
    basis: "Tustin publishes its council records through Granicus.",
  },
  {
    jurisdiction: "villa-park",
    kind: AgencyKind.City,
    basis: "Villa Park publishes its council records through DNN Digital Assets.",
  },
  {
    jurisdiction: "westminster",
    kind: AgencyKind.City,
    basis: "Westminster publishes its council records through Granicus and OnBase.",
  },
  {
    jurisdiction: "yorba-linda",
    kind: AgencyKind.City,
    basis: "Yorba Linda publishes its council records through eScribe.",
  },
];

export const WITHHELD_JURISDICTIONS: readonly string[] = [];

export const PUBLIC_PORTAL_JURISDICTIONS: readonly string[] =
  PUBLISHED_JURISDICTIONS.map((entry) => entry.jurisdiction);

export const PORTAL_NAME = "Council Alerts";

export const PUBLIC_SEARCH_STATEMENT_TIMEOUT_MS = 20_000;

export const PUBLIC_SEARCH_GATEWAY_READ_TIMEOUT_SECONDS = 30;
