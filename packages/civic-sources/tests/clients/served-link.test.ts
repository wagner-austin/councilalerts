import { describe, expect, it } from "vitest";

import { servedLink } from "../../src/clients/served-link.js";

function blanks(): readonly string[] {
  const spaces = [" ", "\t", "\n", "\r", " "];
  const out: string[] = [""];
  for (const a of spaces) {
    out.push(a);
    for (const b of spaces) {
      out.push(a + b);
      for (const c of spaces) {
        out.push(a + b + c);
      }
    }
  }
  return out;
}

describe("servedLink", () => {
  it("reads null and every blank string as no link", () => {
    const read = [null, ...blanks()].map(servedLink);
    expect(read).toHaveLength(1 + 1 + 5 + 25 + 125);
    expect(new Set(read)).toEqual(new Set([null]));
  });

  it("keeps a link, without the whitespace around it, and keeps whitespace inside it", () => {
    expect(
      [
        "https://cityofbrea.cablecast.tv/vod/200-December-16-2025-Brea-City-Council-Meeting-v2/vod.m3u8",
        " https://youtube.com/watch?v=WCwOCQgdV3M\t",
        "\nhttps://example.invalid/a b\n",
      ].map(servedLink),
    ).toEqual([
      "https://cityofbrea.cablecast.tv/vod/200-December-16-2025-Brea-City-Council-Meeting-v2/vod.m3u8",
      "https://youtube.com/watch?v=WCwOCQgdV3M",
      "https://example.invalid/a b",
    ]);
  });

  it("is settled after one reading: reading its answer again changes nothing", () => {
    const inputs = [null, ...blanks(), ...blanks().map((pad) => `${pad}https://example.invalid/x${pad}`)];
    for (const input of inputs) {
      const once = servedLink(input);
      expect(servedLink(once)).toBe(once);
    }
  });
});
