import type { Cheerio, CheerioAPI } from "cheerio";
import { select } from "cheerio-select";
import { isTraversal, parse, SelectorType, type Selector } from "css-what";
import { DomHandler, isTag } from "domhandler";
import type { AnyNode, Document, Element } from "domhandler";
import { Parser } from "htmlparser2";

export const MAX_PAGE_DEPTH = 72;

export class HtmlPageTooDeepError extends Error {
  public constructor() {
    super(
      `HTML_PAGE_TOO_DEEP: the fetched page nests elements more than ${String(MAX_PAGE_DEPTH)} levels deep and is not read`,
    );
    this.name = "HtmlPageTooDeepError";
  }
}

class DepthLimitedHandler extends DomHandler {
  public override onopentag(name: string, attributes: Record<string, string>): void {

    if (this.tagStack.length > MAX_PAGE_DEPTH) {
      throw new HtmlPageTooDeepError();
    }
    super.onopentag(name, attributes);
  }
}

export function parseShallowPage(html: string): Document {
  const handler = new DepthLimitedHandler();
  new Parser(handler).end(html);
  return handler.root;
}

const OF_ONE_ELEMENT: ReadonlySet<SelectorType> = new Set([
  SelectorType.Tag,
  SelectorType.Universal,
  SelectorType.Attribute,
]);

const COMBINATORS: ReadonlySet<SelectorType> = new Set([
  SelectorType.Descendant,
  SelectorType.Child,
  SelectorType.Adjacent,
  SelectorType.Sibling,
]);

function isPlain(token: Selector): boolean {
  if (token.type === SelectorType.Pseudo) {
    return (
      token.name === "not" &&
      Array.isArray(token.data) &&
      token.data.flat().every((inner) => OF_ONE_ELEMENT.has(inner.type))
    );
  }
  return OF_ONE_ELEMENT.has(token.type) || COMBINATORS.has(token.type);
}

function findsTheSame(selector: string, starts: number): boolean {
  return parse(selector).every((tokens) =>
    tokens.every((token, position) =>
      position === 0 && isTraversal(token) ? token.type === SelectorType.Child && starts === 1 : isPlain(token),
    ),
  );
}

function outermost(nodes: readonly AnyNode[]): readonly AnyNode[] {
  const all = new Set(nodes);
  return [...all].filter((node) => {
    for (let above = node.parent; above !== null; above = above.parent) {
      if (all.has(above)) {
        return false;
      }
    }
    return true;
  });
}

function matchesInsideOnly(starts: readonly AnyNode[]): boolean {
  return starts.every((start) => isTag(start) && start.parent !== null && isTag(start.parent));
}

export function searchOneStartAtATime($: CheerioAPI, document: Document): void {
  const find = $.fn.find;
  $.fn.find = function findOneStartAtATime<T extends AnyNode>(
    this: Cheerio<T>,
    sought?: string | Cheerio<Element> | Element,
  ): Cheerio<Element> {
    if (typeof sought !== "string" || !findsTheSame(sought, this.length)) {
      return find.call(this, sought);
    }
    const starts = this.toArray();
    const inside = starts.length === 1 || matchesInsideOnly(starts);
    return $(
      outermost(starts).flatMap((start) =>
        select(sought, start, { context: [inside ? start : document], root: document }),
      ),
    );
  };
}
