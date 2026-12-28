import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";

import { parseShallowPage, searchOneStartAtATime } from "./hostile-html.js";
import { collapseWhitespace } from "./printed-text.js";

export function loadHtml(html: string): CheerioAPI {
  const document = parseShallowPage(html);
  const $ = cheerio.load(document);
  searchOneStartAtATime($, document);
  return $;
}

const META_CHARSET = /<meta[^>]*charset\s*=\s*["']?([A-Za-z0-9_-]+)/i;

const META_CHARSET_SCAN_BYTES = 4096;

export function decodeHtmlBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes);
  }
  const head = new TextDecoder("windows-1252").decode(bytes.subarray(0, META_CHARSET_SCAN_BYTES));
  const declared = META_CHARSET.exec(head)?.[1] ?? "utf-8";
  return new TextDecoder(declared).decode(bytes);
}

export function cleanText(node: Cheerio<AnyNode>): string {
  return collapseWhitespace(node.text());
}
