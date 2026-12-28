import {
  requireRecord,
  requireArrayOf,
  requireBoolean,
  requireIndex,
  requireMatchGroup,
  requireString,
} from "@councilalerts/shared";
import { sameWord } from "../../parsers/agenda-pdf/packet-gaps.js";
import { normalise, tellingWords } from "../../parsers/agenda-pdf/packet-join.js";
import type { AgendaLinkItem } from "./agenda.js";
import { agendaLinkKey } from "./packet.js";

export interface AgendaLinkFile {

  readonly name: string;

  readonly url: string;
}

const FILE_ITEM_NUMBER = /(?:^|\bitem\s*(?:no\.?|number|#)?\s*)(\d{1,2})\s*\.?\s*([a-z])?(?=[\s.\-_,:()]|$)/gi;

const EXTENSION = /\.[a-z0-9]{2,4}$/i;

const MIN_NAMING_WORDS = 2;

const NAMING_NUMBER = /^\d{3,}$/;

interface NamingWords {

  readonly words: readonly string[];

  readonly numbers: readonly string[];
}

function namingWords(text: string): NamingWords {
  const normalised = normalise(text);
  return { words: [...tellingWords(normalised)], numbers: normalised.split(" ").filter((word) => NAMING_NUMBER.test(word)) };
}

export function decodeAgendaLinkFiles(value: unknown, field: string): readonly AgendaLinkFile[] {
  if (value === undefined) {
    return Object.freeze([]);
  }
  const files = requireArrayOf(value, field, (entry, entryField) => {
    const f = requireRecord(entry, entryField);
    return {
      name: requireString(f["fileName"], `${entryField}.fileName`).trim(),
      url: requireString(f["fileUrl"], `${entryField}.fileUrl`),
      public: requireBoolean(f["public"], `${entryField}.public`),
    };
  });
  return Object.freeze(files.filter((file) => file.public).map(({ name, url }) => Object.freeze({ name, url })));
}

export function agendaLinkFileItem(name: string, items: readonly AgendaLinkItem[]): number | null {
  const own = namingWords(name.replace(EXTENSION, ""));

  const named = (candidates: readonly number[]): number | null => {
    const sharing = candidates.flatMap((index) => {
      const title = namingWords(requireIndex(items, index, "agenda items").title);
      const count =
        own.words.filter((word) => title.words.some((other) => sameWord(word, other))).length +
        own.numbers.filter((number) => title.numbers.includes(number)).length;
      return count > 0 ? [{ index, count }] : [];
    });
    const [only] = sharing;
    return sharing.length === 1 && only !== undefined && only.count >= MIN_NAMING_WORDS ? only.index : null;
  };
  const [printed] = name.matchAll(FILE_ITEM_NUMBER);
  if (printed === undefined) {
    return named(items.map((_, index) => index));
  }
  const section = requireMatchGroup(printed, 1);
  const letter = printed[2];
  if (letter !== undefined) {
    const index = items.findIndex((item) => agendaLinkKey(item.number) === `${section}${letter.toUpperCase()}`);
    return index < 0 ? null : index;
  }
  const inSection = items.flatMap((item, index) => (agendaLinkKey(item.number).replace(/[A-Z]+$/, "") === section ? [index] : []));
  const [alone] = inSection;
  return inSection.length === 1 && alone !== undefined ? alone : named(inSection);
}
