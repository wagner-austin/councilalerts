import { requireRecord, requireArrayOf, requireBoolean, requireString } from "@councilalerts/shared";
import { decodeAgendaLinkFiles } from "./files.js";
import type { AgendaLinkFile } from "./files.js";
import { AgendaLinkPublishStatus, agendaLinkLongDate } from "./listing.js";
import type { AgendaLinkTopicPlace } from "./structure.js";
import {
  agendaLinkInPrintedOrder,
  agendaLinkItemNumber,
  agendaLinkSectionsOf,
  agendaLinkTopicPlaceOf,
  requireAgendaLinkNumbering,
} from "./structure.js";

export interface AgendaLinkItem {

  readonly id: string;

  readonly number: string;

  readonly section: string;

  readonly title: string;

  readonly actions: readonly string[];
}

export interface AgendaLinkAgenda {

  readonly id: string;

  readonly publishedOn: string | null;

  readonly items: readonly AgendaLinkItem[];

  readonly unprinted: readonly string[];

  readonly files: readonly AgendaLinkFile[];

  readonly documented: ReadonlySet<string>;
}

interface Topic extends AgendaLinkTopicPlace {
  readonly actions: readonly string[];
  readonly documented: boolean;
}

function topicOf(value: unknown, field: string): Topic {
  const t = requireRecord(value, field);
  const files = requireBoolean(t["attachments"], `${field}.attachments`);
  const details = requireBoolean(t["hasDetails"], `${field}.hasDetails`);
  return {
    ...agendaLinkTopicPlaceOf(t, field, "_id"),
    actions: requireArrayOf(t["subTopics"], `${field}.subTopics`, (action, actionField) =>
      requireString(action, actionField).trim(),
    ),
    documented: files || details,
  };
}

export function decodeAgendaLinkAgenda(raw: unknown): AgendaLinkAgenda {
  const r = requireRecord(raw, "agenda");
  const id = requireString(r["_id"], "agenda._id");
  const field = `agenda ${id}`;
  requireAgendaLinkNumbering(r, field);
  const neverPublished = r["publishedDate"] === undefined && r["publishStatus"] === AgendaLinkPublishStatus.Canceled;
  const publishedOn = neverPublished
    ? null
    : agendaLinkLongDate(requireString(r["publishedDate"], `${field}.publishedDate`), `${field}.publishedDate`);
  const sections = agendaLinkSectionsOf(r, field);
  const topics = requireArrayOf(r["actionTopics"], `${field}.actionTopics`, topicOf).filter((t) => !t.bulk);
  const late = topics.filter((t) => publishedOn === null || t.createdOn > publishedOn);
  const printable = topics.filter((t) => publishedOn !== null && t.createdOn <= publishedOn);
  const items: AgendaLinkItem[] = [];
  sections.forEach((section, index) => {
    agendaLinkInPrintedOrder(
      printable.filter((t) => t.sectionId === section.id),
      field,
      section,
    ).forEach((topic, place) => {
      items.push({
        id: topic.id,
        number: agendaLinkItemNumber(index, place, field, section),
        section: section.title,
        title: topic.title,
        actions: topic.actions,
      });
    });
  });
  const listed = new Set(sections.map((s) => s.id));
  const printed = new Set(items.map((item) => item.id));
  return {
    id,
    publishedOn,
    items: Object.freeze(items),
    unprinted: Object.freeze([...printable.filter((t) => !listed.has(t.sectionId)), ...late].map((t) => t.title)),
    files: decodeAgendaLinkFiles(r["attachments"], `${field}.attachments`),
    documented: new Set(printable.filter((t) => t.documented && printed.has(t.id)).map((t) => t.id)),
  };
}
