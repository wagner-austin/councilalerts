const NAMED_ENTITIES: Readonly<Record<string, string>> = Object.freeze({
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  sect: "§",
  copy: "©",
  reg: "®",
  deg: "°",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
});

const MAX_CODE_POINT = 0x10ffff;

const ENTITY_RE = /&(#[0-9]+|#[xX][0-9A-Fa-f]+|[A-Za-z][A-Za-z0-9]*);/g;

function resolveEntity(body: string): string | null {
  if (body.startsWith("#")) {
    const isHex = body[1] === "x" || body[1] === "X";
    const digits = isHex ? body.slice(2) : body.slice(1);

    const code = Number.parseInt(digits, isHex ? 16 : 10);
    if (code > MAX_CODE_POINT) return null;

    if (code >= 0xd800 && code <= 0xdfff) return null;
    return String.fromCodePoint(code);
  }
  const named = NAMED_ENTITIES[body];
  return named === undefined ? null : named;
}

export function decodeHtmlEntities(raw: string): string {
  return raw.replace(ENTITY_RE, (match: string, body: string): string => {
    const resolved = resolveEntity(body);
    return resolved === null ? match : resolved;
  });
}

export function removeZeroWidthSpaces(text: string): string {
  return text.replace(/[​﻿]/g, "");
}

const INLINE_TAG = /<\/?(?:a|abbr|b|bdi|bdo|cite|code|data|dfn|em|font|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var)\b[^>]*>/gi;

export function htmlToVisibleText(html: string): string {
  const withoutTags = withoutScriptsAndStyles(html).replace(INLINE_TAG, "").replace(/<[^>]+>/g, " ");
  return removeZeroWidthSpaces(decodeHtmlEntities(withoutTags))
    .replace(/\s+/g, " ")
    .trim();
}

function withoutScriptsAndStyles(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ");
}

const LINE_BOUNDARY = /<br\b[^>]*>|<\/?(?:p|div|section|li|ul|ol|h[1-6]|tr|table)\b[^>]*>/gi;

export function htmlToVisibleLines(html: string): readonly string[] {
  return withoutScriptsAndStyles(html)
    .split(LINE_BOUNDARY)
    .map((line) => htmlToVisibleText(line))
    .filter((line) => line.length > 0);
}
