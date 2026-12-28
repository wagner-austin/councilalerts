import { isRecord, requireNumber, requireString } from "@councilalerts/shared";

export interface OnBaseKeywordValue {

  readonly id: string;

  readonly value: string;

  readonly operator: "=" | ">=" | "<=";
}

export interface OnBaseAdvancedSearchParams {

  readonly searchText: string;

  readonly fromDate: string;

  readonly toDate: string;

  readonly docTypeId: number;

  readonly keywords: readonly OnBaseKeywordValue[];

  readonly queryLimit: number;
}

export interface OnBaseAdvancedSearchHit {

  readonly documentId: string;

  readonly name: string;

  readonly summary: string;

  readonly score: number;
}

export function decodeOnBaseAdvancedSearchResponse(
  raw: unknown,
): readonly OnBaseAdvancedSearchHit[] {
  if (!isRecord(raw)) {
    throw new Error("FullTextSearch must be an object");
  }
  const data = raw["Data"];
  if (!Array.isArray(data)) {
    throw new Error("FullTextSearch.Data must be an array");
  }
  const out: OnBaseAdvancedSearchHit[] = [];
  for (let i = 0; i < data.length; i++) {
    const entry = data[i];
    if (!isRecord(entry)) {
      throw new Error(`FullTextSearch[${String(i)}] must be an object`);
    }
    out.push({
      documentId: requireString(
        entry["ID"],
        `FullTextSearch[${String(i)}].ID`,
      ),
      name: requireString(
        entry["Name"],
        `FullTextSearch[${String(i)}].Name`,
      ),
      summary: requireString(
        entry["Summary"],
        `FullTextSearch[${String(i)}].Summary`,
      ),
      score: requireNumber(
        entry["Score"],
        `FullTextSearch[${String(i)}].Score`,
      ),
    });
  }
  return Object.freeze(out);
}
