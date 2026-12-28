import { isGranicusPlayerUrl } from "../../clients/granicus/media-player-parse.js";
import { requireIndex, requireMatchGroup, requireNumber } from "@councilalerts/shared";

import { isProceduralEntry, opensSessionText } from "./entries.js";
import type { AgendaPdfLine } from "./lines.js";
import { isTabbedTitle, titleParts, titleText } from "./title-parts.js";

export enum AgendaLabelKind {

  Number = "number",

  Dotted = "dotted",

  Letter = "letter",

  Prefixed = "prefixed",

  Roman = "roman",
}

export interface AgendaLabel {

  readonly kind: AgendaLabelKind;

  readonly family: string;

  readonly value: number;

  readonly path: readonly number[];

  readonly printed: string;

  readonly rest: string;

  readonly left: number;

  readonly height: number;

  readonly tabbed: boolean;
}

const NUMBER_LABEL = /^(?:([A-Z]{1,3})(-|(?<=^[A-Z]{2})(?=\d)))?(\d{1,2}(?: ?\.\d{1,2}){0,3}) ?(\.?)(?:\s+(.*))?$/;

const LETTER_LABEL = /^([A-Z])\.(?:\s+(.*))?$/;

const NUMBER_LETTER_LABEL = /^(\d{1,2})([A-Z])\.(?:\s+(.*))?$/;

const ROMAN_LABEL = /^(X{0,3}(?:IX|IV|V?I{0,3}))\.(?:\s+(.*))?$/;

const ROMAN_DIGITS: ReadonlyMap<string, number> = new Map([
  ["I", 1],
  ["V", 5],
  ["X", 10],
]);

function romanValue(numeral: string): number {
  let value = 0;
  for (let at = 0; at < numeral.length; at += 1) {
    const digit = requireNumber(ROMAN_DIGITS.get(numeral.charAt(at)), `roman digit of ${numeral}`);
    const next = at + 1 < numeral.length ? requireNumber(ROMAN_DIGITS.get(numeral.charAt(at + 1)), `roman digit of ${numeral}`) : undefined;
    value += next !== undefined && next > digit ? -digit : digit;
  }
  return value;
}

const LETTERED_SUB_LABEL = /^(\d{1,2})\.([a-z])\.(?:\s+(.*))?$/;

const LOWER_LETTER_BASE = 96;

export const LETTER_BASE = 64;

const OCR_SPECK = /^[•·]\s*(?=\d)/;

const OCR_DOTTED = /^[\dS]{1,2}(?:\.[\dS]{1,2})+\.?(?=\s|$)/;

function ocrLabelText(text: string): string {
  const unspecked = text.replace(OCR_SPECK, "");
  const dotted = OCR_DOTTED.exec(unspecked);
  return dotted === null ? unspecked : `${dotted[0].replace(/S/g, "5")}${unspecked.slice(dotted[0].length)}`;
}

export function readAgendaLabel(line: AgendaPdfLine): AgendaLabel | null {
  const [printed, ...others] = line.segments;
  if (printed === undefined) {
    return null;
  }
  const first = { ...printed, text: ocrLabelText(printed.text) };
  const roman = ROMAN_LABEL.exec(first.text);
  if (roman !== null && requireMatchGroup(roman, 1).length > 0) {
    const numeral = requireMatchGroup(roman, 1);
    const restParts = titleParts(first, roman[2], others);
    const value = romanValue(numeral);
    return {
      kind: AgendaLabelKind.Roman,
      family: AgendaLabelKind.Roman,
      value,
      path: [value],
      printed: `${numeral}.`,
      rest: titleText(restParts),
      left: first.left,
      height: line.height,
      tabbed: isTabbedTitle(restParts, line.height),
    };
  }
  const numberLetter = NUMBER_LETTER_LABEL.exec(first.text);
  if (numberLetter !== null) {
    const section = Number(requireMatchGroup(numberLetter, 1));
    const capital = requireMatchGroup(numberLetter, 2);
    const restParts = titleParts(first, numberLetter[3], others);
    if (section === 0) {
      return null;
    }
    return {
      kind: AgendaLabelKind.Dotted,
      family: AgendaLabelKind.Dotted,
      value: capital.charCodeAt(0) - LETTER_BASE,
      path: [section, capital.charCodeAt(0) - LETTER_BASE],
      printed: `${String(section)}${capital}.`,
      rest: titleText(restParts),
      left: first.left,
      height: line.height,
      tabbed: isTabbedTitle(restParts, line.height),
    };
  }
  const number = NUMBER_LABEL.exec(first.text);
  if (number !== null) {
    const prefix = number[1];
    const outline = requireMatchGroup(number, 3).replace(/ /g, "");
    const path = outline.split(".").map(Number);
    const dot = requireMatchGroup(number, 4);
    const value = requireIndex(path, path.length - 1, "agenda label outline number");
    const bareTabbed = path.length === 1 && dot === "" && number[5] === undefined && others.length > 0;
    if ((path.length === 1 && dot !== "." && !bareTabbed) || value === 0) {
      return null;
    }
    const restParts = titleParts(first, number[5], others);
    const kind =
      prefix !== undefined
        ? AgendaLabelKind.Prefixed
        : path.length > 1
          ? AgendaLabelKind.Dotted
          : AgendaLabelKind.Number;
    return {
      kind,
      family: prefix === undefined ? kind : `${kind}:${prefix}`,
      value,
      path,
      printed: `${prefix ?? ""}${number[2] ?? ""}${outline}${dot}`,
      rest: titleText(restParts),
      left: first.left,
      height: line.height,
      tabbed: isTabbedTitle(restParts, line.height),
    };
  }
  const lettered = LETTERED_SUB_LABEL.exec(first.text);
  if (lettered !== null) {
    const section = Number(requireMatchGroup(lettered, 1));
    const lower = requireMatchGroup(lettered, 2);
    const restParts = titleParts(first, lettered[3], others);
    if (section === 0) {
      return null;
    }
    return {
      kind: AgendaLabelKind.Dotted,
      family: AgendaLabelKind.Dotted,
      value: lower.charCodeAt(0) - LOWER_LETTER_BASE,
      path: [section, lower.charCodeAt(0) - LOWER_LETTER_BASE],
      printed: `${String(section)}.${lower}.`,
      rest: titleText(restParts),
      left: first.left,
      height: line.height,
      tabbed: isTabbedTitle(restParts, line.height),
    };
  }
  const letter = LETTER_LABEL.exec(first.text);
  if (letter === null) {
    return null;
  }
  const restParts = titleParts(first, letter[2], others);
  const capital = requireMatchGroup(letter, 1);
  return {
    kind: AgendaLabelKind.Letter,
    family: AgendaLabelKind.Letter,
    value: capital.charCodeAt(0) - LETTER_BASE,
    path: [],
    printed: `${capital}.`,
    rest: titleText(restParts),
    left: first.left,
    height: line.height,
    tabbed: isTabbedTitle(restParts, line.height),
  };
}

const HEADING_CAPITAL_SHARE = 0.8;

const HEADING_MIN_LETTERS = 3;

const HEADING_MAX_LENGTH = 140;

export function isAgendaHeading(text: string): boolean {
  const letters = headingLetters(text);
  return letters.length >= HEADING_MIN_LETTERS && text.length <= HEADING_MAX_LENGTH && isUpperCaseText(text);
}

function headingLetters(text: string): string {
  return requireIndex(text.split("("), 0, "agenda heading text").replace(/[^A-Za-z]/g, "");
}

export function isUpperCaseText(text: string): boolean {
  const letters = headingLetters(text);
  if (letters.length === 0) {
    return true;
  }
  const capitals = letters.replace(/[^A-Z]/g, "").length;
  return capitals / letters.length >= HEADING_CAPITAL_SHARE;
}

const CLOSED_TEXT = /[.)!?:;]$/;

export function isClosedText(text: string): boolean {
  return CLOSED_TEXT.test(text);
}

const BULLETED = /^[•▪◦●■]/;

const HEADING_WITH_VALUE_SEGMENTS = 2;

export function isAgendaHeadingLine(line: AgendaPdfLine): boolean {
  if (line.links.some((link) => !isGranicusPlayerUrl(link)) || BULLETED.test(line.text)) {
    return false;
  }
  const first = requireIndex(line.segments, 0, "agenda line segments");
  return (
    isAgendaHeadingText(line.text) ||
    (line.segments.length === HEADING_WITH_VALUE_SEGMENTS && isAgendaHeading(first.text))
  );
}

const RUN_IN_SEPARATOR = /:|\s[-–]\s/;

export function isAgendaHeadingText(text: string): boolean {
  if (isAgendaHeading(text)) {
    return true;
  }
  const runInLabel = requireIndex(text.split(RUN_IN_SEPARATOR), 0, "agenda heading text");
  return isProceduralEntry(runInLabel) && isAgendaHeading(runInLabel);
}

export function opensSession(line: AgendaPdfLine): boolean {
  return isAgendaHeadingLine(line) && opensSessionText(line.text);
}

const STUDY_SESSION = /\bSTUDY SESSION\b/i;

export function adjournsStudySession(lines: readonly AgendaPdfLine[], index: number, rest: string): boolean {
  const next = lines[index + 1];
  const wrapped = next === undefined || readAgendaLabel(next) !== null ? "" : next.text;
  return STUDY_SESSION.test(`${rest} ${wrapped}`);
}
