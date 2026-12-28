import type { PageSpan } from "@councilalerts/civic-sources";
import { requirePageSpan } from "@councilalerts/civic-sources";
import { buildPageLines } from "../../parsers/agenda-pdf/lines.js";
import type { OpenPdf } from "@councilalerts/shared";
import { requireMatchGroup } from "@councilalerts/shared";

import type { AgendaLinkItem } from "./agenda.js";
import { agendaLinkBoundFiles, agendaLinkPageHeading, placeAgendaLinkFiles } from "./packet.js";
import type { AgendaLinkPacketReading, AgendaLinkReadFile } from "./packet.js";

const ADDED_HEADING = /^ADDED ITEMS? TO (?:THE )?(\S.*?)\s*$/i;

const ADDED_ITEM = /^(\d{1,2})\.?\s*([A-Z])\.\s+(\S.*?)\s*$/;

const ADDED_ACTION = /^-\s*Recommended Action:\s*(.*?)\s*$/i;

export interface AgendaLinkAddendumReading {

  readonly added: readonly AgendaLinkItem[];

  readonly reading: AgendaLinkPacketReading;

  readonly agendaPages: PageSpan;
}

export function agendaLinkAddedItems(lines: readonly string[], addendum: string): readonly AgendaLinkItem[] {
  const added: { number: string; section: string; title: string[]; titleOpen: boolean; action: string[]; actionOpen: boolean }[] = [];
  let section: string | null = null;
  for (const line of lines.map((text) => text.trim())) {
    const heading = ADDED_HEADING.exec(line);
    const item = section === null ? null : ADDED_ITEM.exec(line);
    const action = ADDED_ACTION.exec(line);
    const current = added.at(-1);
    if (heading !== null) {
      section = requireMatchGroup(heading, 1);
    } else if (item !== null && section !== null) {
      const number = `${requireMatchGroup(item, 1)}.${requireMatchGroup(item, 2)}.`;
      added.push({ number, section, title: [requireMatchGroup(item, 3)], titleOpen: true, action: [], actionOpen: false });
    } else if (current === undefined) {
      continue;
    } else if (current.titleOpen && action !== null) {
      current.titleOpen = false;
      current.action.push(requireMatchGroup(action, 1));
      current.actionOpen = !line.endsWith(".");
    } else if (current.titleOpen && line.length > 0 && line === line.toUpperCase()) {
      current.title.push(line);
    } else if (current.actionOpen) {
      current.action.push(line);
      current.actionOpen = !line.endsWith(".");
    } else {
      current.titleOpen = false;
    }
  }
  return Object.freeze(
    added.map((item) =>
      Object.freeze({
        id: `${addendum}#${item.number}`,
        number: item.number,
        section: item.section,
        title: item.title.join(" "),
        actions: Object.freeze(item.action.length === 0 ? [] : [item.action.join(" ")]),
      }),
    ),
  );
}

export async function readAgendaLinkAddendum(
  pdf: OpenPdf,
  name: string,
  meetingDate: string,
  items: readonly AgendaLinkItem[],
): Promise<AgendaLinkAddendumReading | null> {
  const bound = agendaLinkBoundFiles(pdf.outline, pdf.pageCount);

  const firstFile = bound[0];
  const last = firstFile === undefined ? pdf.pageCount : firstFile.pages.first - 1;
  const lines: string[] = [];
  for (let page = 1; page <= last; page += 1) {
    lines.push(...buildPageLines(await pdf.readPage(page)).map((line) => line.text));
  }
  const added = agendaLinkAddedItems(lines, name);
  if (added.length === 0) {
    return null;
  }
  const files: AgendaLinkReadFile[] = [];
  for (const file of bound) {
    files.push({ ...file, heading: await agendaLinkPageHeading(pdf, file.pages.first) });
  }
  const numbered = new Set(added.map((_, index) => items.length + index));
  return Object.freeze({
    added,
    reading: placeAgendaLinkFiles(files, meetingDate, [...items, ...added], numbered),
    agendaPages: requirePageSpan(1, last, `addendum "${name}"'s agenda`),
  });
}
