import { requireRecord } from "@councilalerts/shared";
import {
  requireArrayOf,
  requireBoolean,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

const SECTION_NUMBERING = "numbers";
const ITEM_NUMBERING = "letters";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/;

export const PACIFIC_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export interface AgendaLinkSection {
  readonly id: string;
  readonly title: string;
}

export interface AgendaLinkTopicPlace {
  readonly id: string;
  readonly sectionId: string;

  readonly sectionName: string;

  readonly order: number | null;

  readonly createdOn: string;
  readonly title: string;
  readonly bulk: boolean;
}

export function requireAgendaLinkNumbering(r: Readonly<Record<string, unknown>>, field: string): void {
  const sectionNumbering = requireString(r["groupNumbering"], `${field}.groupNumbering`);
  const itemNumbering = requireString(r["itemNumbering"], `${field}.itemNumbering`);
  if (sectionNumbering !== SECTION_NUMBERING || itemNumbering !== ITEM_NUMBERING) {
    throw new Error(
      `AGENDALINK_NUMBERING_UNKNOWN: ${field} numbers sections by "${sectionNumbering}" and items by "${itemNumbering}"`,
    );
  }
}

export function agendaLinkCreatedOn(id: string, field: string): string {
  if (!OBJECT_ID_PATTERN.test(id)) {
    throw new Error(`AGENDALINK_OBJECT_ID_MALFORMED: ${field} is "${id}"`);
  }
  return PACIFIC_DAY.format(new Date(Number.parseInt(id.slice(0, 8), 16) * 1000));
}

export function agendaLinkSectionsOf(r: Readonly<Record<string, unknown>>, field: string): readonly AgendaLinkSection[] {
  const titles = new Map<string, string>();
  requireArrayOf(r["groupSubheadings"], `${field}.groupSubheadings`, (value, subField) => {
    const s = requireRecord(value, subField);
    const groupId = requireString(s["groupId"], `${subField}.groupId`);
    if (titles.has(groupId)) {
      throw new Error(`AGENDALINK_SUBHEADING_DUPLICATED: ${field} has two subheadings for section ${groupId}`);
    }
    const title = s["groupTitle"] === undefined ? "" : requireString(s["groupTitle"], `${subField}.groupTitle`).trim();
    if (title !== "") {
      titles.set(groupId, title);
    }
    return groupId;
  });
  return requireArrayOf(r["groupOrder"], `${field}.groupOrder`, (value, groupField): AgendaLinkSection => {
    const g = requireRecord(value, groupField);
    const id = requireString(g["_id"], `${groupField}._id`);
    return { id, title: titles.get(id) ?? requireString(g["name"], `${groupField}.name`).trim() };
  });
}

export function agendaLinkTopicPlaceOf(
  t: Readonly<Record<string, unknown>>,
  field: string,
  idKey: "_id" | "id",
): AgendaLinkTopicPlace {
  const id = requireString(t[idKey], `${field}.${idKey}`);
  const group = requireRecord(t["agendaGroup"], `${field}.agendaGroup`);
  const order = t["order"];
  return {
    id,
    sectionId: requireString(group["_id"], `${field}.agendaGroup._id`),
    sectionName: requireString(group["name"], `${field}.agendaGroup.name`).trim(),
    order: order === undefined ? null : requireNumber(order, `${field}.order`),
    createdOn: agendaLinkCreatedOn(id, `${field}.${idKey}`),
    title: requireString(t["title"], `${field}.title`).trim(),
    bulk: requireBoolean(t["bulkTopic"], `${field}.bulkTopic`),
  };
}

export function agendaLinkInPrintedOrder<T extends AgendaLinkTopicPlace>(
  topics: readonly T[],
  field: string,
  section: AgendaLinkSection,
): readonly T[] {

  if (topics.length < 2) {
    return topics;
  }
  const placed = topics.map((topic) => {
    if (topic.order === null) {
      throw new Error(`AGENDALINK_ORDER_MISSING: ${field} section "${section.title}" holds an item without a place beside others`);
    }
    return { topic, order: topic.order };
  });

  return placed.sort((a, b) => a.order - b.order || (a.topic.id < b.topic.id ? -1 : 1)).map((p) => p.topic);
}

export function agendaLinkItemNumber(sectionIndex: number, place: number, field: string, section: AgendaLinkSection): string {
  const letter = LETTERS[place];
  if (letter === undefined) {
    throw new Error(`AGENDALINK_ITEM_LETTERS_EXHAUSTED: ${field} section "${section.title}" prints more than 26 items`);
  }
  return `${String(sectionIndex + 1)}.${letter}.`;
}
