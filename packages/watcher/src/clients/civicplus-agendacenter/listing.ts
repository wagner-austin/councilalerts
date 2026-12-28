import { requireIndex, requireMatchGroup } from "@councilalerts/shared";
import { cleanText, loadHtml } from "../html-dom.js";

export interface AgendaCenterRow {

  readonly agendaId: number;

  readonly date: string;

  readonly title: string;

  readonly agendaFileKey: string;

  readonly minutesFileKey: string | null;
}

const CHANGE_YEAR = /changeYear\((\d{4}),\s*(\d+)\s*,/g;

const FILE_KEY = /^_(\d{2})(\d{2})(\d{4})-(\d+)$/;

const AGENDA_LINK = 'p a[href^="/AgendaCenter/ViewFile/Agenda/"]';

const MINUTES_LINK = 'td.minutes a[href^="/AgendaCenter/ViewFile/Minutes/"]';

export function parseAgendaCenterYears(html: string, categoryId: number): readonly number[] {
  const years = new Set<number>();
  for (const match of html.matchAll(CHANGE_YEAR)) {
    if (Number(match[2]) === categoryId) {
      years.add(Number(match[1]));
    }
  }
  if (years.size === 0) {
    throw new Error(
      `AGENDACENTER_CATEGORY_UNKNOWN: the AgendaCenter page names no archive year for category ${String(categoryId)}`,
    );
  }
  return Object.freeze([...years].sort((a, b) => b - a));
}

function readFileKey(href: string): { readonly key: string; readonly date: string; readonly id: number } {
  const path = requireIndex(href.split("?"), 0, "AgendaCenter ViewFile link");
  const key = path.slice(path.lastIndexOf("/") + 1);
  const match = FILE_KEY.exec(key);
  if (match === null) {
    throw new Error(`AGENDACENTER_ROW_MALFORMED: file key "${key}" is not _MMDDYYYY-<id>`);
  }
  const month = requireMatchGroup(match, 1);
  const day = requireMatchGroup(match, 2);
  const year = requireMatchGroup(match, 3);
  return { key, date: `${year}-${month}-${day}`, id: Number(requireMatchGroup(match, 4)) };
}

export function parseAgendaCenterRows(html: string): readonly AgendaCenterRow[] {
  const $ = loadHtml(html);
  const rows = $("tr.catAgendaRow")
    .toArray()
    .map((row): AgendaCenterRow => {
      const agenda = $(row).find(AGENDA_LINK).first();
      const agendaHref = agenda.attr("href");
      if (agendaHref === undefined) {
        throw new Error("AGENDACENTER_ROW_MALFORMED: a catAgendaRow carries no agenda link");
      }
      const { key, date, id } = readFileKey(agendaHref);
      const minutesHref = $(row).find(MINUTES_LINK).first().attr("href");
      return {
        agendaId: id,
        date,
        title: cleanText(agenda),
        agendaFileKey: key,
        minutesFileKey: minutesHref === undefined ? null : readFileKey(minutesHref).key,
      };
    });
  return Object.freeze(rows);
}
