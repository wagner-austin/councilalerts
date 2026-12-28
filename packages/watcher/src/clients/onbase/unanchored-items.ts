import { requireMatchGroup } from "@councilalerts/shared";
import type { OnBaseAgendaOutlineEntry } from "./agenda-item.js";

export interface PlacedOutlineEntry {

  readonly offset: number;

  readonly entry: OnBaseAgendaOutlineEntry;
}

interface Block {
  readonly start: number;
  readonly html: string;
  readonly text: string;
}

const ANCHOR_MARKER = "loadAgendaItem";

const ROW_END = "</tr>";

const PARAGRAPH_END = "</p>";

const CELL_END = /<\/td>/g;

const PRINTED_ITEM = /^(?:CS-?)?\d{1,2}\.\s+([A-Z].{8,})$/;

const HEADING = /^[^a-z0-9]*[A-Z][^a-z]*$/;

const NUMBERED = /^(?:CS-?)?\d{1,2}\./;

const SESSION_HEADING = /^(?:OPEN|CLOSED) SESSION$/;

function blocksOf(html: string, strip: (fragment: string) => string): Block[] {
  const blocks: Block[] = [];
  const push = (start: number, fragment: string): void => {

    const text = strip(fragment.replace(CELL_END, " $&"));
    if (text !== "") blocks.push({ start, html: fragment, text });
  };
  let at = 0;
  for (const piece of html.split(ROW_END)) {
    const rowAt = piece.lastIndexOf("<tr");
    const prose = rowAt < 0 ? piece : piece.slice(0, rowAt);
    let paragraphAt = at;
    for (const paragraph of prose.split(PARAGRAPH_END)) {
      push(paragraphAt, paragraph);
      paragraphAt += paragraph.length + PARAGRAPH_END.length;
    }
    if (rowAt >= 0) push(at + rowAt, piece.slice(rowAt));
    at += piece.length + ROW_END.length;
  }
  return blocks;
}

function printedTitle(text: string, heading: Block | null): string | null {
  const item = PRINTED_ITEM.exec(text);
  if (item !== null) return requireMatchGroup(item, 1);
  return heading !== null && SESSION_HEADING.test(heading.text) && !HEADING.test(text) && !NUMBERED.test(text) ? text : null;
}

export function unanchoredOutlineEntries(
  html: string,
  strip: (fragment: string) => string,
): readonly PlacedOutlineEntry[] {
  const entries: PlacedOutlineEntry[] = [];
  let previous: Block | null = null;
  for (const block of blocksOf(html, strip)) {
    const heading = previous !== null && !previous.html.includes(ANCHOR_MARKER) && HEADING.test(previous.text) ? previous : null;
    const title = block.html.includes(ANCHOR_MARKER) ? null : printedTitle(block.text, heading);
    if (title !== null) {
      if (heading !== null) {
        entries.push({ offset: heading.start, entry: { itemId: null, isSection: true, anchorText: heading.text } });
      }
      entries.push({ offset: block.start, entry: { itemId: null, isSection: false, anchorText: title } });
    }
    previous = block;
  }
  return entries;
}
