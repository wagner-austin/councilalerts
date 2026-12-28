import { requireIndex } from "@councilalerts/shared";

import type { AgendaPdfLine } from "./lines.js";
import { isAgendaHeading } from "./labels.js";
import type { AgendaLabel } from "./labels.js";
import { opensSpeakerList } from "./line-neighbours.js";
import type { OutlineHeading } from "./outline-headings.js";
import type { OutlineNode } from "./outline.js";

export interface Level {

  readonly left: number;

  readonly family: string;

  readonly titles: number | null;

  last: OutlineNode;

  resumeFrom?: OutlineNode | null;
}

export interface WalkState {
  readonly lines: readonly AgendaPdfLine[];
  readonly nodes: OutlineNode[];
  readonly headings: OutlineHeading[];
  readonly levels: Level[];

  readonly closed: Level[];

  speakers: AgendaLabel | null;
}

export function isSpeaker(state: WalkState, label: AgendaLabel, index: number): boolean {
  if (isAgendaHeading(label.rest)) {
    return false;
  }
  const last = state.speakers;
  return last === null
    ? label.value === 1 && opensSpeakerList(state.lines, index)
    : label.family === last.family && label.value === last.value + 1;
}

const OUT_OF_ORDER = /\bout of order\b/i;

export function outOfOrderRun(state: WalkState, label: AgendaLabel, index: number, tolerance: number): number {
  for (let at = state.levels.length - 1; at >= 0; at -= 1) {
    const level = requireIndex(state.levels, at, "outline levels");
    if (
      level.family === label.family &&
      Math.abs(level.left - label.left) <= tolerance &&
      label.value > 1 &&
      label.value !== level.last.label.value + 1 &&
      state.lines.slice(level.last.lineIndex + 1, index).some((line) => OUT_OF_ORDER.test(line.text))
    ) {
      return at;
    }
  }
  return -1;
}

export function skippedSectionRun(
  state: WalkState,
  label: AgendaLabel,
  index: number,
  tolerance: number,
  isHeading: (node: OutlineNode) => boolean,
): number {
  if (!isHeading({ label, lineIndex: index, parent: null, children: [] })) {
    return -1;
  }
  for (let at = state.levels.length - 1; at >= 0; at -= 1) {
    const level = requireIndex(state.levels, at, "outline levels");
    if (
      level.family === label.family &&
      Math.abs(level.left - label.left) <= tolerance &&
      label.value === level.last.label.value + 2 &&
      isHeading(level.last)
    ) {
      return at;
    }
  }
  return -1;
}

export function countsOnFromEarlierSection(
  state: WalkState,
  label: AgendaLabel,
  section: OutlineNode,
  tolerance: number,
): boolean {
  for (let at = state.nodes.length - 1; at >= 0; at -= 1) {
    const node = requireIndex(state.nodes, at, "outline nodes");
    const parent = node.parent;
    if (parent !== null && parent !== section && parent.label.family === section.label.family && node.label.family === label.family) {
      return node.label.value + 1 === label.value && Math.abs(node.label.left - label.left) <= tolerance;
    }
  }
  return false;
}
