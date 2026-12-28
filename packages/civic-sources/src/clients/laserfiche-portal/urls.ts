const LASERFICHE_NUMERIC_ID = /^\d+$/;

export function parseLaserficheDocIdParam(
  url: string,
): { readonly paramName: "docid"; readonly paramValue: string } | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (!parsed.pathname.endsWith("/ElectronicFile.aspx")) return null;
  const docId = parsed.searchParams.get("docid");
  if (docId === null || !LASERFICHE_NUMERIC_ID.test(docId)) return null;
  return Object.freeze({ paramName: "docid", paramValue: docId });
}
