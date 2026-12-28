import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import { isProceduralEntry } from "../../parsers/agenda-pdf/entries.js";
import { normalise } from "../../parsers/agenda-pdf/packet-join.js";
import { normaliseNumber, OTHER_DOCUMENTS_ITEM } from "@councilalerts/civic-sources";
import { requireIndex } from "@councilalerts/shared";

import { numberedByLabel } from "./indented-items.js";

const MIN_NAMING_WORDS = 3;

interface Placed {

  readonly item: ParsedAgendaItem;

  readonly at: number;
}

function names(title: string): boolean {
  return title.split(" ").length >= MIN_NAMING_WORDS;
}

export function numberByPrintedAgenda(
  listed: readonly ParsedAgendaItem[],
  printedItems: readonly ParsedAgendaItem[],
): readonly ParsedAgendaItem[] {
  const labelled = listed.map(numberedByLabel);
  const printed = printedItems.filter((entry) => entry.number !== OTHER_DOCUMENTS_ITEM);
  const printedNumbers = new Set(printed.map((entry) => normaliseNumber(entry.number)));
  if (labelled.some((item) => item.number !== "" && !printedNumbers.has(normaliseNumber(item.number)))) {
    return Object.freeze(labelled.map((item) => Object.freeze(item)));
  }
  return Object.freeze(joinPrinted(labelled, printed));
}

function joinPrinted(listed: readonly ParsedAgendaItem[], printed: readonly ParsedAgendaItem[]): readonly ParsedAgendaItem[] {
  const titles = printed.map((entry) => normalise(entry.title));
  const texts = printed.map((entry) => ` ${normalise(`${entry.title} ${entry.description ?? ""}`)} `);
  const keys = listed.map((item) => normalise(item.title));
  const taken = new Map<number, number>();
  const take = (opens: (key: string, title: string) => boolean): void => {
    keys.forEach((key, index) => {
      if (key === "" || taken.has(index)) {
        return;
      }
      const at = titles.findIndex(
        (title, entry) =>
          requireIndex(printed, entry, "printed entries").number !== "" &&
          ![...taken.values()].includes(entry) &&
          opens(key, title),
      );
      if (at !== -1) {
        taken.set(index, at);
      }
    });
  };
  take((key, title) => title === key || title.startsWith(`${key} `));
  take((key, title) => names(title) && key.startsWith(`${title} `));

  const placed: Placed[] = listed.map((item, index) => {
    const at = taken.get(index);
    if (at !== undefined) {
      const entry = requireIndex(printed, at, "printed entries");
      return { item: { ...item, number: entry.number, section: entry.section }, at };
    }
    const key = requireIndex(keys, index, "listed keys");

    const heading = names(key)
      ? printed.findIndex(
        (entry, at) =>
          entry.number === "" && !isProceduralEntry(entry.title) && requireIndex(texts, at, "printed texts").includes(` ${key} `),
      )
      : -1;
    return heading === -1
      ? { item, at: printed.length }
      : { item: { ...item, section: requireIndex(printed, heading, "printed entries").title }, at: heading };
  });
  const used = new Set(taken.values());
  printed.forEach((entry, at) => {
    if (entry.number !== "" && !used.has(at)) {
      placed.push({ item: entry, at });
    }
  });

  return placed.sort((a, b) => a.at - b.at).map(({ item }) => Object.freeze(item));
}
