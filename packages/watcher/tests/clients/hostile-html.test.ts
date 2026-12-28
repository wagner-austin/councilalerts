import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { parseDocument } from "htmlparser2";
import { describe, expect, it } from "vitest";

import {
  HtmlPageTooDeepError,
  MAX_PAGE_DEPTH,
  searchOneStartAtATime,
} from "../../src/clients/hostile-html.js";
import { loadHtml } from "../../src/clients/html-dom.js";

function nested(levels: number): string {
  return `${"<div>".repeat(levels)}deepest${"</div>".repeat(levels)}`;
}

interface BothWays {
  readonly plain: CheerioAPI;
  readonly ours: CheerioAPI;

  readonly leftToCheerio: () => number;
}

function bothWays(html: string): BothWays {
  const document = parseDocument(html);
  const ours = cheerio.load(document);
  const find = ours.fn.find;
  let asked = 0;
  ours.fn.find = function counted<T extends AnyNode>(
    this: Cheerio<T>,
    sought?: string | Cheerio<Element> | Element,
  ): Cheerio<Element> {
    asked += 1;
    return find.call(this, sought);
  };
  searchOneStartAtATime(ours, document);
  return { plain: cheerio.load(document), ours, leftToCheerio: () => asked };
}

function idsOf(selection: Cheerio<Element>): readonly (string | undefined)[] {
  return selection.toArray().map((element) => element.attribs["id"]);
}

describe("a page that nests too deep", () => {
  it("is refused by a named error that gives the limit, one level past it", () => {
    expect(loadHtml(nested(MAX_PAGE_DEPTH))("div")).toHaveLength(MAX_PAGE_DEPTH);
    expect(() => loadHtml(nested(MAX_PAGE_DEPTH + 1))).toThrow(HtmlPageTooDeepError);
    expect(() => loadHtml(nested(MAX_PAGE_DEPTH + 1))).toThrow(
      "HTML_PAGE_TOO_DEEP: the fetched page nests elements more than 72 levels deep and is not read",
    );
  });

  it("is refused wherever on the page the deep part stands", () => {
    expect(() => loadHtml(`<p>first</p>${nested(MAX_PAGE_DEPTH + 1)}<p>last</p>`)).toThrow(HtmlPageTooDeepError);
  });

  it("is refused at the first element too deep, not after a parse no test would wait for", () => {
    expect(() => loadHtml(nested(1_000_000))).toThrow(HtmlPageTooDeepError);
  });

  it("is told from a page as deep as allowed whose elements were closed again, void ones included", () => {
    const branch = nested(MAX_PAGE_DEPTH - 1).replace("deepest", "<br><img src=x><p>one<p>two");
    expect(loadHtml(branch.repeat(3))("p")).toHaveLength(6);
  });

  it("is told from one with many elements side by side", () => {
    expect(loadHtml(nested(1).repeat(MAX_PAGE_DEPTH * 10))("div")).toHaveLength(MAX_PAGE_DEPTH * 10);
  });
});

describe("find", () => {
  it("is replaced on every page the shared loader returns, and on no other page", () => {
    const cheeriosOwn = cheerio.load("").fn.find;
    expect(loadHtml("<p>x</p>").fn.find).not.toBe(cheeriosOwn);
    expect(cheerio.load("<p>x</p>").fn.find).toBe(cheeriosOwn);
  });

  const TWO_ROWS = "<table><tr><td id=a>1</td><td id=b>2</td></tr><tr><td id=c>3</td><td id=d>4</td></tr></table>";

  it.each([
    ["td", ["a", "b", "c", "d"]],
    ["td:not(#b)", ["a", "c", "d"]],
    ["td + td", ["b", "d"]],
    ["#a, #d", ["a", "d"]],
  ])("searches each start by itself for %s", (selector, ids) => {
    const { ours, leftToCheerio } = bothWays(TWO_ROWS);
    expect(idsOf(ours("tr").find(selector))).toEqual(ids);
    expect(leftToCheerio()).toBe(0);
  });

  it.each([
    ["a position in the whole result", "td:first", ["a"]],
    ["the last position", "td:last", ["d"]],
    ["a numbered position", "td:eq(2)", ["c"]],
    ["positions below a number", "td:lt(3)", ["a", "b", "c"]],
    ["positions above a number", "td:gt(2)", ["d"]],
    ["even positions", "td:even", ["a", "c"]],
    ["odd positions", "td:odd", ["b", "d"]],
    ["a position later in a list", "#d, td:first", ["a", "d"]],
    ["a position inside :not()", "td:not(:first)", ["b", "c", "d"]],
    ["a pseudo-class", "td:first-child", ["a", "c"]],
    ["children of several starts", "> td", ["a", "b", "c", "d"]],
    ["children later in a list", "#a, > #c", ["a", "c"]],
  ])("leaves %s to cheerio's own", (_kind, selector, ids) => {
    const { plain, ours, leftToCheerio } = bothWays(TWO_ROWS);
    expect(idsOf(ours("tr").find(selector))).toEqual(ids);
    expect(leftToCheerio()).toBe(1);
    expect(idsOf(plain("tr").find(selector))).toEqual(ids);
  });

  it("leaves :scope, siblings of the start and an element to look for to cheerio's own", () => {
    const { plain, ours } = bothWays(TWO_ROWS);
    for (const $ of [plain, ours]) {
      expect(idsOf($("tr").find(":scope > #c"))).toEqual(["c"]);
      expect(idsOf($("tr").first().find("+ tr").children())).toEqual(["c", "d"]);
      expect(idsOf($("tr").first().find("~ tr").children())).toEqual(["c", "d"]);
      expect(idsOf($("tr").first().find($("#b")))).toEqual(["b"]);
    }
  });

  it("takes the children of a single start by itself", () => {
    const { ours, leftToCheerio } = bothWays("<ul><li id=a><ul><li id=b></li></ul></li><li id=c></li></ul>");
    expect(idsOf(ours("ul").first().find("> li"))).toEqual(["a", "c"]);
    expect(leftToCheerio()).toBe(0);
  });

  it("finds an element once when one start stands in another, whatever their order", () => {
    const { plain, ours } = bothWays("<div id=o><div id=i><a id=x></a></div><a id=y></a></div>");
    for (const starts of ["#o, #i", "#i, #o"]) {
      const [first, second] = starts.split(", ");
      for (const $ of [plain, ours]) {
        const from = [...$(first).toArray(), ...$(second).toArray(), ...$(first).toArray()];
        expect(idsOf($(from).find("a"))).toEqual(["x", "y"]);
      }
    }
  });

  it("looks around the starts for the outer part of a selector only when cheerio does", () => {
    const page = "<main><blockquote><div id=in><a id=x></a></div></blockquote></main><div id=top></div>";
    const { plain, ours } = bothWays(page);
    for (const $ of [plain, ours]) {
      expect(idsOf($("#in").find("blockquote a"))).toEqual([]);
      expect(idsOf($("#in, main").find("blockquote a"))).toEqual(["x"]);
      expect(idsOf($("#in, #top").find("blockquote a"))).toEqual(["x"]);
    }
  });
});
