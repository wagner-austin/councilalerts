import type { CheerioAPI } from "cheerio";
import type { AnyNode, Text } from "domhandler";
import { isTag, isText } from "domhandler";
import { cleanText, loadHtml } from "../html-dom.js";
import { collapseWhitespace } from "../printed-text.js";

export enum YearPageTokenKind {
  Heading = "heading",
  Text = "text",
  Link = "link",
}

export interface YearPageToken {

  readonly kind: YearPageTokenKind;

  readonly text: string;

  readonly href: string | null;
}

export const MONTH_DAY =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})\b/i;

function opensParagraph(node: Text): boolean {
  const parent = node.parent;
  if (parent === null || !isTag(parent) || parent.name !== "p") {
    return false;
  }
  return parent.children.find((c) => !(isText(c) && c.data.trim() === "")) === node;
}

function walk($: CheerioAPI, nodes: readonly AnyNode[], inAccordion: boolean, out: YearPageToken[]): void {
  for (const node of nodes) {
    if (isText(node)) {
      const text = collapseWhitespace(node.data);
      if (text !== "") {
        const heading = !inAccordion && opensParagraph(node) && MONTH_DAY.test(text);
        out.push({ kind: heading ? YearPageTokenKind.Heading : YearPageTokenKind.Text, text, href: null });
      }
    } else if (isTag(node)) {
      const element = $(node);
      const href = element.attr("href");
      if (element.hasClass("su-spoiler-title")) {
        out.push({ kind: YearPageTokenKind.Heading, text: cleanText(element), href: null });
      } else if (node.name === "a" && href !== undefined) {
        out.push({ kind: YearPageTokenKind.Link, text: cleanText(element), href: href.trim() });
      } else if ((node.name === "b" || node.name === "strong") && MONTH_DAY.test(cleanText(element))) {
        out.push({ kind: YearPageTokenKind.Heading, text: cleanText(element), href: null });
      } else {
        walk($, node.children, inAccordion || element.hasClass("su-spoiler-content"), out);
      }
    }
  }
}

export function tokenizeYearPage(html: string): readonly YearPageToken[] {
  const $ = loadHtml(html);
  const out: YearPageToken[] = [];
  walk($, $.root().contents().toArray(), false, out);
  return Object.freeze(out);
}
