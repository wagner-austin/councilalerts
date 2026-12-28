import { requireIndex } from "@councilalerts/shared";

import { isAdjournment } from "./entries.js";
import type { AgendaPdfLine } from "./lines.js";
import {
  AgendaLabelKind,
  adjournsStudySession,
  isAgendaHeading,
  isAgendaHeadingLine,
  readAgendaLabel,
} from "./labels.js";
import type { AgendaLabel } from "./labels.js";
import { letterLabelFromRoman, numberLabelFromMisreadFive } from "./label-readings.js";
import {
  agendaColumnTolerance,
  endsHere,
  opensRecommendation,
  recommendsBetween,
  runsOnFromParagraph,
  sessionOpensBetween,
  titleColumn,
} from "./line-neighbours.js";
import { absorbWrappedHeading, headingBetween, recordHeading } from "./outline-headings.js";
import type { OutlineHeading } from "./outline-headings.js";
import {
  countsOnFromEarlierSection,
  isSpeaker,
  outOfOrderRun,
  skippedSectionRun,
} from "./outline-runs.js";
import type { Level, WalkState } from "./outline-runs.js";
import { sectionName } from "./run-in-heading.js";

export interface OutlineNode {

  readonly label: AgendaLabel;

  readonly lineIndex: number;

  readonly parent: OutlineNode | null;

  readonly children: OutlineNode[];
}

export interface AgendaOutline {

  readonly nodes: readonly OutlineNode[];

  readonly headings: readonly OutlineHeading[];

  readonly lastLine: number;
}

function acceptDotted(state: WalkState, label: AgendaLabel, index: number): OutlineNode | null {
  const parentPath = label.path.slice(0, -1).join(".");
  const at = state.levels.findIndex((level) => level.last.label.path.join(".") === parentPath);
  const level = state.levels[at];
  if (level === undefined) {
    return isSectionLetterItem(label) ? acceptLetteredItem(state, label, index, parentPath) : null;
  }
  const parent = level.last;
  const previous = parent.children[parent.children.length - 1];
  const repeats =
    previous !== undefined &&
    label.value === previous.label.value &&
    Math.abs(label.left - previous.label.left) <= agendaColumnTolerance(label.height);
  const counts =
    previous === undefined
      ? label.value === 1
      : previous.label.kind === AgendaLabelKind.Dotted && (label.value === previous.label.value + 1 || repeats);
  if (!counts) {
    return null;
  }
  const node: OutlineNode = { label, lineIndex: index, parent, children: [] };
  parent.children.push(node);
  state.levels.length = at + 1;
  state.levels.push({ left: label.left, family: label.family, titles: titleColumn(state.lines, index), last: node });
  return node;
}

function acceptLetteredItem(state: WalkState, label: AgendaLabel, index: number, parentPath: string): OutlineNode | null {
  const sibling = state.levels.findIndex(
    (level) =>
      level.last.parent === null &&
      level.last.label.path.slice(0, -1).join(".") === parentPath &&
      label.value === level.last.label.value + 1,
  );
  if (sibling >= 0) {
    state.levels.length = sibling + 1;
    return nextInRun(requireIndex(state.levels, sibling, "outline levels"), label, index);
  }
  const last = state.nodes[state.nodes.length - 1];
  if (last !== undefined && !headingBetween(state.headings, last.lineIndex, index, label.left, agendaColumnTolerance(label.height))) {
    return null;
  }
  state.closed.push(...state.levels);
  state.levels.length = 0;
  return openRun(state, label, index, null);
}

function openRun(
  state: WalkState,
  label: AgendaLabel,
  index: number,
  parent: OutlineNode | null,
): OutlineNode {
  const node: OutlineNode = { label, lineIndex: index, parent, children: [] };
  parent?.children.push(node);
  state.levels.push({ left: label.left, family: label.family, titles: titleColumn(state.lines, index), last: node });
  return node;
}

function continuedRun(levels: readonly Level[], label: AgendaLabel, fits: (level: Level) => boolean): number {
  for (let at = levels.length - 1; at >= 0; at -= 1) {
    const level = requireIndex(levels, at, "outline levels");
    const resumes = level.resumeFrom !== undefined && level.resumeFrom !== null && label.value === level.resumeFrom.label.value + 1;
    if (level.family === label.family && (label.value === level.last.label.value + 1 || resumes) && fits(level)) {
      return at;
    }
  }
  return -1;
}

function pastHeading(state: WalkState, index: number, tolerance: number): (level: Level) => boolean {
  return (level) => headingBetween(state.headings, level.last.lineIndex, index, level.left, tolerance);
}

function acceptLabel(
  state: WalkState,
  read: AgendaLabel,
  index: number,
  titleOf: (node: OutlineNode) => string,
): OutlineNode | null {
  const { levels, headings } = state;
  const tolerance = agendaColumnTolerance(read.height);
  const label = asFiveWhenCounting(levels, asLetterWhenCounting(levels, read, tolerance), tolerance);
  if (isSpeaker(state, label, index)) {
    state.speakers = label;
    return null;
  }
  state.speakers = null;
  const outermost = levels[0];
  if (
    outermost !== undefined &&
    levels.every((level) => level.left > label.left + tolerance) &&
    continuedRun([outermost], label, () => true) === 0
  ) {

    levels.length = 0;
    return openRun(state, label, index, null);
  }
  let top = levels[levels.length - 1];
  while (top !== undefined && top.left > label.left + tolerance) {
    levels.pop();
    top = levels[levels.length - 1];
  }
  const first = label.value === 1;
  if (first && opensRecommendation(state.lines, index)) {
    return null;
  }
  if (top === undefined) {
    return first ? openRun(state, label, index, null) : resumeRun(state, label, index, tolerance);
  }

  const sameColumn = continuedRun(
    levels,
    label,
    (level) =>
      Math.abs(level.left - label.left) <= tolerance ||
      Math.abs(level.last.label.left - label.left) <= tolerance ||
      inGutter(level, label, tolerance),
  );
  const continuing = sameColumn >= 0 ? sameColumn : continuedRun(levels, label, pastHeading(state, index, tolerance));
  if (continuing >= 0) {
    levels.length = continuing + 1;
    return nextInRun(requireIndex(levels, continuing, "outline levels"), label, index);
  }
  const detour = outOfOrderRun(state, label, index, tolerance);
  if (detour >= 0) {
    levels.length = detour + 1;
    const run = requireIndex(levels, detour, "outline levels");
    run.resumeFrom = run.resumeFrom ?? run.last;
    return nextInRun(run, label, index);
  }
  const skipping = skippedSectionRun(state, label, index, tolerance, (node) => isAgendaHeading(titleOf(node)));
  if (skipping >= 0) {
    levels.length = skipping + 1;
    return nextInRun(requireIndex(levels, skipping, "outline levels"), label, index);
  }
  const headingSinceTop = headingBetween(headings, top.last.lineIndex, index, top.left, tolerance);
  const listUnderDotted = top.last.label.kind === AgendaLabelKind.Dotted && label.kind === AgendaLabelKind.Number;
  if (Math.abs(top.left - label.left) <= tolerance) {
    if (
      first &&
      label.family !== top.family &&
      !listUnderDotted &&
      isAgendaHeading(titleOf(top.last)) &&
      !sessionOpensBetween(state.lines, top.last.lineIndex, index) &&
      (!headingSinceTop || runNests(state.nodes, top.last))
    ) {

      return openRun(state, label, index, top.last);
    }
    if (first && headingSinceTop) {
      levels.pop();
      return openRun(state, label, index, null);
    }
    return null;
  }
  if (!first && !countsOnFromEarlierSection(state, label, top.last, tolerance)) {
    return null;
  }
  if (!headingSinceTop && (isAgendaHeading(titleOf(top.last)) || sectionName(top.last.label, titleOf(top.last)) !== null)) {

    return listUnderDotted ||
      isSectionLetterItem(top.last.label) ||
      recommendsBetween(state.lines, top.last.lineIndex, index)
      ? null
      : openRun(state, label, index, top.last);
  }
  if (first && headingSinceTop) {
    state.closed.push(...levels);
    levels.length = 0;
    return openRun(state, label, index, null);
  }
  return null;
}

const SECTION_LETTER_PRINTED = /^\d{1,2}[A-Z]\.$/;

function isSectionLetterItem(label: AgendaLabel): boolean {
  return SECTION_LETTER_PRINTED.test(label.printed);
}

function runNests(nodes: readonly OutlineNode[], node: OutlineNode): boolean {
  return nodes.some(
    (other) => other.parent === node.parent && other.label.family === node.label.family && other.children.length > 0,
  );
}

function inGutter(level: Level, label: AgendaLabel, tolerance: number): boolean {
  return level.titles !== null && label.left > level.left + tolerance && label.left < level.titles - tolerance;
}

function nextInRun(run: Level, label: AgendaLabel, index: number): OutlineNode {
  const node: OutlineNode = { label, lineIndex: index, parent: run.last.parent, children: [] };
  run.last.parent?.children.push(node);
  run.last = node;

  if (run.resumeFrom !== undefined && run.resumeFrom !== null && label.value === run.resumeFrom.label.value + 1) {
    run.resumeFrom = null;
  }
  return node;
}

function resumeRun(state: WalkState, label: AgendaLabel, index: number, tolerance: number): OutlineNode | null {
  const at = continuedRun(state.closed, label, (level) => Math.abs(level.left - label.left) <= tolerance);
  if (at < 0) {
    return null;
  }
  const run = requireIndex(state.closed, at, "closed runs");
  state.closed.splice(at, 1);
  state.levels.push(run);
  return nextInRun(run, label, index);
}

function asLetterWhenCounting(levels: readonly Level[], label: AgendaLabel, tolerance: number): AgendaLabel {
  if (label.kind !== AgendaLabelKind.Roman || label.printed.length !== 2) {
    return label;
  }
  const letter = letterLabelFromRoman(label);
  return continuedRun(levels, letter, (level) => Math.abs(level.left - letter.left) <= tolerance) >= 0 ? letter : label;
}

function asFiveWhenCounting(levels: readonly Level[], label: AgendaLabel, tolerance: number): AgendaLabel {
  if (label.kind !== AgendaLabelKind.Letter || label.printed !== "S.") {
    return label;
  }
  const five = numberLabelFromMisreadFive(label);
  return continuedRun(levels, five, (level) => Math.abs(level.left - five.left) <= tolerance) >= 0 ? five : label;
}

export function walkAgendaOutline(
  lines: readonly AgendaPdfLine[],
  titleOf: (node: OutlineNode) => string,
): AgendaOutline {
  const state: WalkState = { lines, nodes: [], headings: [], levels: [], closed: [], speakers: null };
  for (const [index, line] of lines.entries()) {
    const label = readAgendaLabel(line);
    if (label === null) {
      if (isAgendaHeadingLine(line) && !runsOnFromParagraph(lines, index)) {
        recordHeading(lines, state.headings, index);
        if (isAdjournment(line.text) && endsHere(lines, index)) {
          return { nodes: state.nodes, headings: state.headings, lastLine: absorbWrappedHeading(lines, state.headings, index) };
        }
      }
      continue;
    }
    const node =
      label.kind === AgendaLabelKind.Dotted
        ? acceptDotted(state, label, index)
        : acceptLabel(state, label, index, titleOf);
    if (node === null) {
      continue;
    }
    state.nodes.push(node);
    if (isAdjournment(label.rest) && !adjournsStudySession(lines, index, label.rest) && endsHere(lines, index)) {
      return { nodes: state.nodes, headings: state.headings, lastLine: index };
    }
  }
  return { nodes: state.nodes, headings: state.headings, lastLine: lines.length - 1 };
}
