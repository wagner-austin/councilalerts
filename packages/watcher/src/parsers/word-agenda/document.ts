import { isTag, isText, type AnyNode, type Element } from "domhandler";
import { parseDocument } from "htmlparser2";

import { ContentKind, sniffContentKind } from "@councilalerts/shared";
import { readZipArchive } from "../../zip-archive.js";
import { collapseWhitespace } from "../../clients/printed-text.js";

export interface WordLink {

  readonly url: string;

  readonly text: string;
}

export interface WordParagraph {

  readonly text: string;

  readonly bold: boolean;

  readonly links: readonly WordLink[];
}

export interface WordDocument {

  readonly paragraphs: readonly WordParagraph[];

  readonly fieldLinks: boolean;
}

const DOCUMENT_PART = "word/document.xml";

const RELATIONSHIPS_PART = "word/_rels/document.xml.rels";

const STYLES_PART = "word/styles.xml";

const OFF_VALUES: ReadonlySet<string> = new Set(["0", "false", "off"]);

const HYPERLINK_FIELD = /\bHYPERLINK\b/;

interface StyleBold {

  readonly bold: boolean | null;

  readonly basedOn: string | null;
}

interface StylesBold {

  readonly styles: ReadonlyMap<string, StyleBold>;

  readonly defaultParagraph: string | null;

  readonly runDefault: boolean;
}

function parsePart(bytes: Uint8Array): readonly AnyNode[] {
  return parseDocument(new TextDecoder("utf-8").decode(bytes), { xmlMode: true }).children;
}

const ALTERNATE_RENDERING = "mc:Fallback";

function elementsNamed(nodes: readonly AnyNode[], name: string): readonly Element[] {
  return nodes
    .filter(isTag)
    .filter((element) => element.name !== ALTERNATE_RENDERING)
    .flatMap((element) => [...(element.name === name ? [element] : []), ...elementsNamed(element.children, name)]);
}

function childNamed(element: Element | undefined, name: string): Element | undefined {
  return element?.children.filter(isTag).find((child) => child.name === name);
}

function textOf(element: Element): string {
  return element.children.map((child) => (isText(child) ? child.data : "")).join("");
}

function boldSetting(properties: Element | undefined): boolean | null {
  const bold = childNamed(properties, "w:b");
  if (bold === undefined) {
    return null;
  }
  const value = bold.attribs["w:val"];
  return value === undefined || !OFF_VALUES.has(value.toLowerCase());
}

function readStylesBold(bytes: Uint8Array | undefined): StylesBold {
  const nodes = bytes === undefined ? [] : parsePart(bytes);
  const styles = new Map<string, StyleBold>();
  let defaultParagraph: string | null = null;
  for (const style of elementsNamed(nodes, "w:style")) {
    const id = style.attribs["w:styleId"];
    if (id === undefined) {
      continue;
    }
    styles.set(id, {
      bold: boldSetting(childNamed(style, "w:rPr")),
      basedOn: childNamed(style, "w:basedOn")?.attribs["w:val"] ?? null,
    });
    if (style.attribs["w:type"] === "paragraph" && style.attribs["w:default"] === "1") {
      defaultParagraph = id;
    }
  }
  const runDefaults = elementsNamed(nodes, "w:rPrDefault")[0];
  return { styles, defaultParagraph, runDefault: boldSetting(childNamed(runDefaults, "w:rPr")) === true };
}

function styleBold(styles: StylesBold, id: string | null): boolean | null {
  const seen = new Set<string>();
  for (let at = id; at !== null && !seen.has(at);) {
    seen.add(at);
    const style = styles.styles.get(at);
    if (style === undefined) {
      return null;
    }
    if (style.bold !== null) {
      return style.bold;
    }
    at = style.basedOn;
  }
  return null;
}

function readExternalTargets(bytes: Uint8Array | undefined): ReadonlyMap<string, string> {
  const nodes = bytes === undefined ? [] : parsePart(bytes);
  return new Map(
    elementsNamed(nodes, "Relationship").flatMap((relationship): readonly (readonly [string, string])[] => {
      const { Id: id, Target: target, TargetMode: mode } = relationship.attribs;
      return id === undefined || target === undefined || mode !== "External" ? [] : [[id, target]];
    }),
  );
}

interface ParagraphRun {
  readonly text: string;
  readonly bold: boolean;
  readonly link: string | null;
}

function paragraphRuns(
  nodes: readonly AnyNode[],
  link: string | null,
  paragraphBold: boolean | null,
  styles: StylesBold,
  targets: ReadonlyMap<string, string>,
): readonly ParagraphRun[] {
  return nodes.filter(isTag).flatMap((element): readonly ParagraphRun[] => {
    if (element.name === "w:p" || element.name === "w:pPr") {
      return [];
    }
    if (element.name === "w:r") {
      const properties = childNamed(element, "w:rPr");
      const characterStyle = childNamed(properties, "w:rStyle")?.attribs["w:val"] ?? null;
      const bold = boldSetting(properties) ?? styleBold(styles, characterStyle) ?? paragraphBold ?? styles.runDefault;
      return [{ text: runText(element), bold, link }];
    }
    const id = element.name === "w:hyperlink" ? element.attribs["r:id"] : undefined;
    const target = id === undefined ? link : (targets.get(id) ?? link);
    return paragraphRuns(element.children, target, paragraphBold, styles, targets);
  });
}

function runText(run: Element): string {
  return run.children
    .filter(isTag)
    .map((child) => (child.name === "w:t" ? textOf(child) : child.name === "w:tab" || child.name === "w:br" ? " " : ""))
    .join("");
}

function readParagraph(paragraph: Element, styles: StylesBold, targets: ReadonlyMap<string, string>): WordParagraph | null {
  const paragraphStyle = childNamed(childNamed(paragraph, "w:pPr"), "w:pStyle")?.attribs["w:val"] ?? styles.defaultParagraph;
  const runs = paragraphRuns(paragraph.children, null, styleBold(styles, paragraphStyle), styles, targets).filter(
    (run) => run.text.trim().length > 0,
  );
  if (runs.length === 0) {
    return null;
  }
  const links: WordLink[] = [];
  for (const run of runs) {
    const last = links[links.length - 1];
    if (run.link === null) {
      continue;
    }
    if (last !== undefined && last.url === run.link) {
      links[links.length - 1] = { url: run.link, text: `${last.text}${run.text}` };
    } else {
      links.push({ url: run.link, text: run.text });
    }
  }
  return {
    text: collapseWhitespace(runs.map((run) => run.text).join("")),
    bold: runs.every((run) => run.bold),
    links: links.map((link) => ({ url: link.url, text: collapseWhitespace(link.text) })),
  };
}

export function readWordDocument(bytes: Uint8Array): WordDocument | null {
  if (sniffContentKind(bytes) !== ContentKind.Zip) {
    return null;
  }
  const parts = readZipArchive(bytes);
  const body = parts.get(DOCUMENT_PART);
  if (body === undefined) {
    return null;
  }
  const nodes = parsePart(body);
  const styles = readStylesBold(parts.get(STYLES_PART));
  const targets = readExternalTargets(parts.get(RELATIONSHIPS_PART));
  const fieldLinks =
    elementsNamed(nodes, "w:fldSimple").some((field) => HYPERLINK_FIELD.test(field.attribs["w:instr"] ?? "")) ||
    elementsNamed(nodes, "w:instrText").some((instruction) => HYPERLINK_FIELD.test(textOf(instruction)));
  const paragraphs = elementsNamed(nodes, "w:p").flatMap((paragraph) => {
    const read = readParagraph(paragraph, styles, targets);
    return read === null ? [] : [read];
  });
  return { paragraphs, fieldLinks };
}
