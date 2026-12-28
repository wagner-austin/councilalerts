import type { PrimeGovAgendaPage } from "./items.js";
import { loadHtml, cleanText } from "../html-dom.js";

export interface PrimeGovAgendaPageServed {
  readonly kind: "page";

  readonly page: PrimeGovAgendaPage;
}

export interface PrimeGovPortalErrorServed {
  readonly kind: "portal_error";

  readonly message: string;
}

export function readPrimeGovPortalError(html: string): string | null {
  const $ = loadHtml(html);
  const page = $("body#Error_Page");
  if (page.length === 0) {
    return null;
  }
  return cleanText(page.find(".errorText p"));
}
