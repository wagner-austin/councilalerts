import { describe, expect, it } from "vitest";

import { decodeHtmlBytes, loadHtml } from "../../src/clients/html-dom.js";

const CP1252_APOSTROPHE = 0x92;

function ascii(text: string): number[] {
  return [...text].map((c) => c.charCodeAt(0));
}

describe("decodeHtmlBytes", () => {
  it("decodes a page in the windows-1252 its http-equiv meta declares", () => {
    const bytes = Uint8Array.from([
      ...ascii('<html><head><meta http-equiv=Content-Type content="text/html; charset=windows-1252"></head><p>Anaheim'),
      CP1252_APOSTROPHE,
      ...ascii("s</p>"),
    ]);
    expect(decodeHtmlBytes(bytes)).toContain("<p>Anaheim’s</p>");
  });

  it("decodes a page that declares nothing as UTF-8", () => {
    expect(decodeHtmlBytes(new TextEncoder().encode("<p>café</p>"))).toBe("<p>café</p>");
  });

  it("lets a byte order mark decide over the meta tag, and drops the mark", () => {
    const text = '<meta charset="windows-1252"><p>–</p>';
    const le = Uint8Array.from([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
    const be = Uint8Array.from([0xfe, 0xff, ...[...text].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff])]);
    const utf8 = Uint8Array.from([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)]);
    expect([decodeHtmlBytes(le), decodeHtmlBytes(be), decodeHtmlBytes(utf8)]).toEqual([text, text, text]);
  });

  it("refuses a charset the decoder does not know", () => {
    expect(() => decodeHtmlBytes(new TextEncoder().encode('<meta charset="x-no-such-charset"><p>x</p>'))).toThrow(
      RangeError,
    );
  });
});

describe("loadHtml", () => {
  it("parses consecutive low surrogates without throwing", () => {
    const $ = loadHtml("<p id='t'>a\uDC00\uDC00b</p>");
    expect($("#t").text()).toBe("a\uDC00\uDC00b");
  });
});
