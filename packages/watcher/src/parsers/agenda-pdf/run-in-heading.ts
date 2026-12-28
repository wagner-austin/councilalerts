import { AgendaLabelKind } from "./labels.js";
import type { AgendaLabel } from "./labels.js";

const RUN_IN_HEADING = /^([A-Z][A-Za-z'’]*(?:[ /][A-Z][A-Za-z'’]*){0,3})\.(?:\s|$)/;

const DASHED_HEADING = /^([A-Z][A-Z'’&/]*(?: [A-Z][A-Z'’&/]*)*?) (?:[-–—]|I(?= [A-Z][a-z])) \S/;

const ABBREVIATED_LAST_WORD = /(?:^|[ /])(?:No|Nos|St|Ave|Blvd|Dr|Mr|Mrs|Ms|Inc|Co|Corp|Ltd|Jr|Sr)$/;

export function runInHeading(title: string): string | null {
  const name = RUN_IN_HEADING.exec(title)?.[1] ?? null;
  return name === null || ABBREVIATED_LAST_WORD.test(name) ? null : name;
}

export function sectionName(label: AgendaLabel, title: string): string | null {
  return runInHeading(title) ?? (label.kind === AgendaLabelKind.Roman ? DASHED_HEADING.exec(title)?.[1] ?? null : null);
}
