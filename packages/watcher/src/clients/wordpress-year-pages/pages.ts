import { requireNumber, requireRecord, requireString } from "@councilalerts/shared";
import { cleanText, loadHtml } from "../html-dom.js";

function decodeCountHeader(raw: string | undefined, field: string): number {
  if (raw === undefined) {
    throw new Error(`${field} is missing`);
  }
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${field} must be a non-negative decimal integer, got ${JSON.stringify(raw)}`);
  }
  return Number.parseInt(raw, 10);
}

export interface WordpressPage {

  readonly id: number;

  readonly parent: number;

  readonly slug: string;

  readonly link: string;

  readonly title: string;

  readonly contentHtml: string;
}

export interface WordpressPageListPage {

  readonly pages: readonly WordpressPage[];

  readonly total: number;

  readonly totalPages: number;
}

function decodeWordpressPage(raw: unknown, field: string): WordpressPage {
  const record = requireRecord(raw, field);
  const title = requireRecord(record["title"], `${field}.title`);
  const content = requireRecord(record["content"], `${field}.content`);
  return {
    id: requireNumber(record["id"], `${field}.id`),
    parent: requireNumber(record["parent"], `${field}.parent`),
    slug: requireString(record["slug"], `${field}.slug`),
    link: requireString(record["link"], `${field}.link`),
    title: cleanText(loadHtml(requireString(title["rendered"], `${field}.title.rendered`)).root()),
    contentHtml: requireString(content["rendered"], `${field}.content.rendered`),
  };
}

export function decodeWordpressPageListPage(
  body: unknown,
  headers: Readonly<Record<string, string>>,
  field: string,
): WordpressPageListPage {
  if (!Array.isArray(body)) {
    throw new Error(`${field} must be an array`);
  }
  return {
    pages: Object.freeze(body.map((raw: unknown, i) => decodeWordpressPage(raw, `${field}[${String(i)}]`))),
    total: decodeCountHeader(headers["x-wp-total"], `${field}.header["x-wp-total"]`),
    totalPages: decodeCountHeader(headers["x-wp-totalpages"], `${field}.header["x-wp-totalpages"]`),
  };
}
