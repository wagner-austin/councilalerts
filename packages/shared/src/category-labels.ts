export const JURISDICTION_LABELS: Readonly<Record<string, string>> = {
  "aliso-viejo": "Aliso Viejo",
  anaheim: "Anaheim",
  brea: "Brea",
  "buena-park": "Buena Park",
  "city-of-orange": "City of Orange",
  "costa-mesa": "Costa Mesa",
  cypress: "Cypress",
  "dana-point": "Dana Point",
  "fountain-valley": "Fountain Valley",
  fullerton: "Fullerton",
  gardengrove: "Garden Grove",
  "huntington-beach": "Huntington Beach",
  irvine: "Irvine",
  "la-habra": "La Habra",
  "la-palma": "La Palma",
  "laguna-beach": "Laguna Beach",
  "laguna-hills": "Laguna Hills",
  "laguna-niguel": "Laguna Niguel",
  "laguna-woods": "Laguna Woods",
  "lake-forest": "Lake Forest",
  "los-alamitos": "Los Alamitos",
  "mission-viejo": "Mission Viejo",
  "newport-beach": "Newport Beach",
  placentia: "Placentia",
  "rancho-santa-margarita": "Rancho Santa Margarita",
  "san-clemente": "San Clemente",
  "san-juan-capistrano": "San Juan Capistrano",
  "santa-ana": "Santa Ana",
  "seal-beach": "Seal Beach",
  stanton: "Stanton",
  tustin: "Tustin",
  "villa-park": "Villa Park",
  westminster: "Westminster",
  "yorba-linda": "Yorba Linda",
};

export const BODY_LABELS: Readonly<Record<string, string>> = {};

const DOC_TYPE_LABELS: Readonly<Record<string, string>> = {
  agenda: "Agenda",
  minutes: "Minutes",
  transcript: "Transcript",
  attachment: "Attachment",
  "staff-report": "Staff Report",
  video: "Video",
  memo: "Memo",
  ordinance: "Ordinance",
  packet: "Full Packet",
};

export const ACRONYM_SLUG_WORDS: Readonly<Record<string, string>> = {};

function titleCaseSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => {
      if (w.length === 0) return w;
      const acronym = ACRONYM_SLUG_WORDS[w];
      if (acronym !== undefined) return acronym;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

function resolveJurisdictionLabel(slug: string): string {
  if (slug.length === 0) return "";
  return JURISDICTION_LABELS[slug] ?? titleCaseSlug(slug);
}

function resolveBodyLabel(slug: string): string {
  if (slug.length === 0) return "";
  return BODY_LABELS[slug] ?? titleCaseSlug(slug);
}

function resolveDocTypeLabel(slug: string): string {
  if (slug.length === 0) return "";
  return DOC_TYPE_LABELS[slug] ?? titleCaseSlug(slug);
}

export interface CategoryLabels {
  readonly jurisdictionLabel: string;
  readonly bodyLabel: string;
  readonly docTypeLabel: string;
}

export function resolveCategoryLabels(category: string): CategoryLabels {
  const firstDot = category.indexOf(".");
  if (firstDot === -1) {
    return {
      jurisdictionLabel: resolveJurisdictionLabel(category),
      bodyLabel: "",
      docTypeLabel: "",
    };
  }
  const jurisdictionSlug = category.slice(0, firstDot);
  const afterFirst = category.slice(firstDot + 1);
  const secondDotInRest = afterFirst.indexOf(".");
  if (secondDotInRest === -1) {
    return {
      jurisdictionLabel: resolveJurisdictionLabel(jurisdictionSlug),
      bodyLabel: resolveBodyLabel(afterFirst),
      docTypeLabel: "",
    };
  }
  const bodySlug = afterFirst.slice(0, secondDotInRest);
  const lastDot = category.lastIndexOf(".");
  const docTypeSlug = category.slice(lastDot + 1);
  return {
    jurisdictionLabel: resolveJurisdictionLabel(jurisdictionSlug),
    bodyLabel: resolveBodyLabel(bodySlug),
    docTypeLabel: resolveDocTypeLabel(docTypeSlug),
  };
}
