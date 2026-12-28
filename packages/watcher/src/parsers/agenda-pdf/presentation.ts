import { openPdf, type OpenPdf } from "@councilalerts/shared";

const PRESENTATION_MIN_PAGES = 3;

export async function isPresentation(pdf: OpenPdf): Promise<boolean> {
  if (pdf.pageCount < PRESENTATION_MIN_PAGES) {
    return false;
  }
  for (let pageNumber = 1; pageNumber <= pdf.pageCount; pageNumber += 1) {
    const page = await pdf.readPage(pageNumber);
    if (page.width <= page.height) {
      return false;
    }
  }
  return true;
}

export async function readsAsPresentation(bytes: Uint8Array): Promise<boolean> {
  const pdf = await openPdf(bytes);
  try {
    return await isPresentation(pdf);
  } finally {
    await pdf.close();
  }
}
