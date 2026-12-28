import type { HttpClient } from "@councilalerts/shared";
import { itemizeAgendaPdf } from "../../parsers/agenda-pdf/agenda.js";
import { printedItemNumbers } from "../../parsers/agenda-pdf/printed-packet.js";
import type { AgendaPdfItem } from "../../parsers/agenda-pdf/itemize.js";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { isPdfBytes, requireMatchGroup } from "@councilalerts/shared";
import { fetchOkBytes, readPrintedAgendaBytes } from "../printed-agenda.js";

const AGENDA_ENTRY = /^agenda$/i;

const ITEM_NUMBER_NAME = /^(\d{1,2})([A-Z])?(?:\(\d+\)|( ?\d+))?\s*(?:[-–]|\.pdf$)/i;

function namedItemNumber(attachment: ParsedAttachment): string | null {
  const match = ITEM_NUMBER_NAME.exec(attachment.title.trim());
  if (match === null) {
    return null;
  }
  const letter = match[2];
  if (letter === undefined) {
    return match[3] === undefined ? requireMatchGroup(match, 1) : null;
  }
  return `${requireMatchGroup(match, 1)}${letter.toUpperCase()}`;
}

function projects(item: ParsedAgendaItem, entry: AgendaPdfItem): boolean {
  return item.number === entry.number && item.title === entry.title && item.section === entry.section;
}

export async function readContainedAgenda(http: HttpClient, container: PrintedAgenda): Promise<PrintedAgenda> {
  const agendaEntry = container.items.find((item) => AGENDA_ENTRY.test(item.title.trim()) && item.attachments.length === 1);
  const agendaFile = agendaEntry?.attachments[0];
  const named = container.items
    .flatMap((item) => (item === agendaEntry ? [] : item.attachments))
    .flatMap((attachment) => {
      const number = namedItemNumber(attachment);
      return number === null ? [] : [{ attachment, number }];
    });
  if (agendaFile === undefined || named.length === 0) {
    return container;
  }
  const bytes = await fetchOkBytes(http, agendaFile.url);
  if (!isPdfBytes(bytes)) {
    return container;
  }
  const entries = (await itemizeAgendaPdf(bytes)).items;
  const read = await readPrintedAgendaBytes(bytes, agendaFile.url);
  const taken = new Set<string>();
  const items = read.items.map((item) => {
    const entry = entries.find((candidate) => projects(item, candidate));
    const numbers = entry === undefined ? [] : printedItemNumbers(entry);
    const own = named.filter(({ number }) => numbers.includes(number)).map(({ attachment }) => attachment);
    own.forEach((attachment) => taken.add(attachment.url));
    return own.length === 0 ? item : { ...item, attachments: [...item.attachments, ...own] };
  });
  const leftovers = container.items.flatMap((item) => {
    const left = item.attachments.filter((attachment) => !taken.has(attachment.url));
    return left.length === 0 ? [] : [{ ...item, attachments: left }];
  });
  return Object.freeze({
    items: Object.freeze([...items, ...leftovers]),
    notice: read.notice,
    sitting: read.sitting,
    date: read.date,
    unplaced: read.unplaced,
  });
}
