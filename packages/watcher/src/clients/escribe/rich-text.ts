import type { CheerioAPI } from "cheerio";
import { isTag } from "domhandler";
import type { AnyNode, Element } from "domhandler";

import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { requireMatchGroup } from "@councilalerts/shared";

import { attachmentsOf, FILE_LINKS } from "./attachments.js";
import { cleanText } from "../html-dom.js";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";

const BLOCK_SELECTOR = "div, p, blockquote, table, ul, ol, li, h1, h2, h3, h4, h5, h6, section, center";

const BOLD_SELECTOR = "strong, b";

const NUMBER_CELL = /^([0-9]{1,3}|[A-Z])\.\)?$/;

const TIME_OF_DAY = /^\d{1,2}:\d{2}\s*[AP]\.?M\.?/i;

const ADJOURNMENT = /^ADJOURNMENT\b/i;

interface Block {
  readonly kind: "heading" | "numbered" | "table" | "text";

  readonly number: string;

  readonly text: string;

  readonly links: readonly Element[];
}

interface Entry {
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly description: string[];
  readonly links: Element[];
}

function fileLinks($: CheerioAPI, nodes: readonly AnyNode[]): readonly Element[] {
  return nodes.flatMap((node) => {
    if (!isTag(node)) {
      return [];
    }
    return $(node).is(FILE_LINKS) ? [node] : $(node).find(FILE_LINKS).toArray();
  });
}

function entirelyBold($: CheerioAPI, nodes: readonly AnyNode[], container: Element, text: string): boolean {
  if ($(container).closest(BOLD_SELECTOR).length > 0) {
    return true;
  }
  const outermost = nodes.flatMap((node) => {
    if (!isTag(node)) {
      return [];
    }
    if ($(node).is(BOLD_SELECTOR)) {
      return [node];
    }
    return $(node)
      .find(BOLD_SELECTOR)
      .toArray()
      .filter((bold) => $(bold).parents(BOLD_SELECTOR).length === 0);
  });
  return cleanText($(outermost)) === text;
}

function tableBlock($: CheerioAPI, table: Element): Block {
  const cells = $(table).find("tr").first().children("td").toArray();
  const [numberCell, titleCell] = cells;
  const number = numberCell === undefined ? "" : cleanText($(numberCell));
  const match = NUMBER_CELL.exec(number);
  if (match === null || titleCell === undefined) {

    const prose = $(table)
      .find("td, th")
      .toArray()
      .filter((cell) => $(cell).find("td, th").length === 0)
      .map((cell) => cleanText($(cell)))
      .filter((text) => text !== "")
      .join(" ");
    return { kind: "table", number: "", text: prose, links: fileLinks($, [table]) };
  }
  const title = cleanText($(titleCell));
  if (title === "") {
    throw new Error(`ESCRIBE_AGENDA_MALFORMED: numbered row ${number} has no title`);
  }
  return { kind: "numbered", number: `${requireMatchGroup(match, 1)}.`, text: title, links: fileLinks($, [table]) };
}

function isBlock($: CheerioAPI, node: AnyNode): node is Element {
  return isTag(node) && ($(node).is(BLOCK_SELECTOR) || $(node).find(BLOCK_SELECTOR).length > 0);
}

function flatten($: CheerioAPI, root: Element): readonly Block[] {

  $(root).find("style, script").remove();
  const blocks: Block[] = [];
  const pushRun = (nodes: readonly AnyNode[], container: Element): void => {
    const text = cleanText($(nodes));
    const links = fileLinks($, nodes);
    if (text === "" && links.length === 0) {
      return;
    }
    const heading = text !== "" && entirelyBold($, nodes, container, text) && !/[a-z]/.test(text) && !TIME_OF_DAY.test(text);
    blocks.push({ kind: heading ? "heading" : "text", number: "", text, links });
  };
  const walk = (el: Element): void => {
    if (el.tagName === "table") {
      blocks.push(tableBlock($, el));
      return;
    }
    if ($(el).find(BLOCK_SELECTOR).length === 0) {
      pushRun([el], el);
      return;
    }
    let run: AnyNode[] = [];
    for (const child of el.children) {
      if (isBlock($, child)) {
        pushRun(run, el);
        run = [];
        walk(child);
      } else {
        run.push(child);
      }
    }
    pushRun(run, el);
  };
  walk(root);
  return blocks;
}

export function walkRichTextItems(
  $: CheerioAPI,
  root: Element,
  base: string,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAgendaItem[] {
  const entries: Entry[] = [];
  let heading: Entry | null = null;
  let headingHasItems = false;
  let current: Entry | null = null;
  let adjourned = false;
  const closeHeading = (): void => {
    if (heading !== null && !headingHasItems) {
      entries.push(heading);
    }
    heading = null;
    headingHasItems = false;
  };
  for (const block of flatten($, root)) {
    if (adjourned && block.kind !== "text") {

      break;
    }
    if (block.kind === "heading") {
      closeHeading();
      heading = { number: "", title: block.text, section: null, description: [], links: [...block.links] };
      current = heading;
      adjourned = ADJOURNMENT.test(block.text);
      continue;
    }
    if (heading === null || current === null) {

      continue;
    }
    if (block.kind === "numbered") {
      headingHasItems = true;
      current = { number: block.number, title: block.text, section: heading.title, description: [], links: [...block.links] };
      entries.push(current);
      continue;
    }
    const linksOnly = block.links.length > 0 && cleanText($(block.links)) === block.text;
    if (block.text !== "" && !linksOnly) {
      current.description.push(block.text);
    }
    current.links.push(...block.links);
  }
  closeHeading();
  return entries.map(
    (entry): ParsedAgendaItem => ({
      number: entry.number,
      title: entry.title,
      section: entry.section,
      action: null,
      description: entry.description.length > 0 ? entry.description.join(" ") : null,
      attachments: attachmentsOf($, $(entry.links), base, classifyFile),
    }),
  );
}
