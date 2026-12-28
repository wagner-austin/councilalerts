export enum ContentKind {
  Pdf = "pdf",
  Html = "html",
  Xml = "xml",
  Zip = "zip",
  Image = "image",
  Unknown = "unknown",
}

const SNIFF_WINDOW = 1024;

const UTF8_BOM = "﻿";

export function sniffContentKind(bytes: Uint8Array): ContentKind {
  if (startsWithAscii(bytes, "%PDF-")) {
    return ContentKind.Pdf;
  }
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {

    return ContentKind.Zip;
  }
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return ContentKind.Image;
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return ContentKind.Image;
  }
  if (startsWithAscii(bytes, "GIF8")) {
    return ContentKind.Image;
  }

  const head = decodeHead(bytes).replace(UTF8_BOM, "").trimStart();
  const lowered = head.toLowerCase();
  if (lowered.startsWith("<?xml")) {
    return lowered.includes("<html") ? ContentKind.Html : ContentKind.Xml;
  }
  if (lowered.startsWith("<!doctype html") || lowered.startsWith("<html")) {
    return ContentKind.Html;
  }
  return ContentKind.Unknown;
}

export function kindForExtension(filename: string): ContentKind | null {
  const dot = filename.lastIndexOf(".");
  if (dot < 0) {
    return null;
  }
  const ext = filename.slice(dot + 1).toLowerCase();
  switch (ext) {
    case "pdf":
      return ContentKind.Pdf;
    case "html":
    case "htm":
      return ContentKind.Html;
    case "xml":
      return ContentKind.Xml;
    case "zip":
    case "docx":
    case "xlsx":
    case "pptx":
      return ContentKind.Zip;
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
      return ContentKind.Image;
    default:
      return null;
  }
}

export class DownloadContentMismatchError extends Error {

  readonly expected: ContentKind;

  readonly actual: ContentKind;

  constructor(
    source: string,
    filename: string,
    expected: ContentKind,
    actual: ContentKind,
    excerpt: string,
  ) {
    super(
      `${source} returned ${actual} content, but '${filename}' asks for ` +
        `${expected}. Nothing was saved. This is usually an anti-bot ` +
        `interstitial, a login wall, or a soft-404 answered with HTTP ` +
        `200 — all of which are the right size and the wrong document. ` +
        `First bytes: ${excerpt}`,
    );
    this.name = "DownloadContentMismatchError";
    this.expected = expected;
    this.actual = actual;
  }
}

const SIGNATURE_BEARING: ReadonlySet<ContentKind> = new Set<ContentKind>([
  ContentKind.Pdf,
  ContentKind.Zip,
  ContentKind.Image,
]);

export function requireContentMatchesExtension(
  source: string,
  filename: string,
  bytes: Uint8Array,
): ContentKind {
  const actual = sniffContentKind(bytes);
  const expected = kindForExtension(filename);
  if (expected === null || actual === expected) {
    return actual;
  }
  if (!SIGNATURE_BEARING.has(expected)) {
    return actual;
  }
  throw new DownloadContentMismatchError(
    source,
    filename,
    expected,
    actual,
    excerptFor(bytes),
  );
}

function excerptFor(bytes: Uint8Array): string {
  const text = decodeHead(bytes)
    .replace(UTF8_BOM, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}

function decodeHead(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(
    bytes.subarray(0, SNIFF_WINDOW),
  );
}

function startsWithAscii(bytes: Uint8Array, literal: string): boolean {
  const codes: number[] = [];
  for (const ch of literal) {
    codes.push(ch.charCodeAt(0));
  }
  return startsWithBytes(bytes, codes);
}

function startsWithBytes(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) {
    return false;
  }
  return prefix.every((code, i) => bytes[i] === code);
}
