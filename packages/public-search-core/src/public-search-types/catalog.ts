export interface PublicCatalogCategoryJson {

  readonly category: string;

  readonly docType: string;
  readonly docTypeLabel: string;
  readonly documents: number;
  readonly oldestMeetingDate: string | null;
  readonly newestMeetingDate: string | null;

  readonly lastIngestedAt: string | null;
}

export interface PublicCatalogBodyJson {

  readonly body: string;
  readonly bodyLabel: string;
  readonly documents: number;

  readonly oldestMeetingDate: string | null;
  readonly newestMeetingDate: string | null;
  readonly lastIngestedAt: string | null;
  readonly categories: readonly PublicCatalogCategoryJson[];
}

export interface PublicCatalogJurisdictionJson {

  readonly jurisdiction: string;
  readonly jurisdictionLabel: string;

  readonly kind: string;

  readonly basis: string;
  readonly documents: number;

  readonly oldestMeetingDate: string | null;

  readonly newestMeetingDate: string | null;

  readonly lastIngestedAt: string | null;
  readonly bodies: readonly PublicCatalogBodyJson[];
}

export interface PublicCatalogKindJson {
  readonly kind: string;

  readonly kindLabel: string;
}

export interface PublicCatalogResponseJson {

  readonly floorDate: string;
  readonly documents: number;

  readonly kinds: readonly PublicCatalogKindJson[];
  readonly jurisdictions: readonly PublicCatalogJurisdictionJson[];
}

export function laterDate(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a > b ? a : b;
}

export function earlierDate(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}
