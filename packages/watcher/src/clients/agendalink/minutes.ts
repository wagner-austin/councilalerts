import { requireRecord, requireArrayOf, requireString } from "@councilalerts/shared";
import { agendaLinkScheduleDate } from "./listing.js";
import { agendaLinkNoteText } from "./minutes-notes.js";
import type { AgendaLinkTopicPlace } from "./structure.js";
import {
  PACIFIC_DAY,
  agendaLinkInPrintedOrder,
  agendaLinkItemNumber,
  agendaLinkSectionsOf,
  agendaLinkTopicPlaceOf,
  requireAgendaLinkNumbering,
} from "./structure.js";
import { collapseWhitespace } from "../printed-text.js";

export enum AgendaLinkVoteKind {
  Yea = "Yea",
  Nay = "Nay",
  Abstain = "Abstain",
  Recuse = "Recuse",
  Absent = "Absent",
}

const VOTE_KINDS: ReadonlyMap<string, AgendaLinkVoteKind> = new Map([
  ["positive", AgendaLinkVoteKind.Yea],
  ["negative", AgendaLinkVoteKind.Nay],
  ["abstain", AgendaLinkVoteKind.Abstain],
  ["recuse", AgendaLinkVoteKind.Recuse],
  ["absent", AgendaLinkVoteKind.Absent],
]);

export interface AgendaLinkVote {
  readonly member: string;
  readonly vote: AgendaLinkVoteKind;
}

export interface AgendaLinkMotion {

  readonly type: string;
  readonly movedBy: string;
  readonly secondedBy: string;

  readonly wording: string;

  readonly passed: boolean | null;
  readonly votes: readonly AgendaLinkVote[];
}

export interface AgendaLinkMinutesItem {

  readonly number: string;
  readonly title: string;

  readonly notes: string;
  readonly motions: readonly AgendaLinkMotion[];
}

export interface AgendaLinkMinutesSection {

  readonly number: string;
  readonly title: string;

  readonly notes: string;

  readonly motions: readonly AgendaLinkMotion[];
  readonly items: readonly AgendaLinkMinutesItem[];
}

export interface AgendaLinkMember {
  readonly name: string;

  readonly title: string;
}

export interface AgendaLinkMinutes {

  readonly id: string;

  readonly date: string;

  readonly board: string;

  readonly scheduled: string;

  readonly calledToOrder: string | null;

  readonly adjourned: string | null;
  readonly present: readonly AgendaLinkMember[];
  readonly absent: readonly AgendaLinkMember[];

  readonly sections: readonly AgendaLinkMinutesSection[];
}

interface Topic extends AgendaLinkTopicPlace {
  readonly notes: string;
  readonly motions: readonly AgendaLinkMotion[];
}

const PACIFIC_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  hour: "numeric",
  minute: "2-digit",
});

function voteOf(value: unknown, field: string): AgendaLinkVote {
  const v = requireRecord(value, field);
  const counts = requireString(v["counts"], `${field}.counts`);
  const kind = VOTE_KINDS.get(counts);
  if (kind === undefined) {
    throw new Error(`AGENDALINK_VOTE_UNKNOWN: ${field}.counts is "${counts}"`);
  }
  return { member: requireString(v["member"], `${field}.member`).trim(), vote: kind };
}

function motionOf(value: unknown, field: string): AgendaLinkMotion {
  const m = requireRecord(value, field);

  const result = m["votingResult"];
  if (result !== undefined && result !== null && typeof result !== "boolean") {
    throw new Error(`AGENDALINK_MOTION_RESULT_UNREADABLE: ${field}.votingResult is ${typeof result}`);
  }
  return {
    type: requireString(m["motionType"], `${field}.motionType`).trim(),
    movedBy: requireString(m["motionedBy"], `${field}.motionedBy`).trim(),
    secondedBy: requireString(m["secondedBy"], `${field}.secondedBy`).trim(),
    wording: collapseWhitespace(requireString(m["wording"], `${field}.wording`)),
    passed: result ?? null,
    votes: requireArrayOf(m["votes"], `${field}.votes`, voteOf),
  };
}

function memberOf(value: unknown, field: string): AgendaLinkMember {
  const m = requireRecord(value, field);
  return { name: requireString(m["name"], `${field}.name`).trim(), title: requireString(m["title"], `${field}.title`).trim() };
}

function topicOf(value: unknown, field: string): Topic {
  const t = requireRecord(value, field);
  return {
    ...agendaLinkTopicPlaceOf(t, field, "id"),
    notes: agendaLinkNoteText(requireString(t["minutesInfo"], `${field}.minutesInfo`), `${field}.minutesInfo`),
    motions: requireArrayOf(t["motions"], `${field}.motions`, motionOf),
  };
}

function instantOf(r: Readonly<Record<string, unknown>>, key: string, field: string): string | null {
  const value = r[key];
  if (value === undefined || value === null) {
    return null;
  }
  const text = requireString(value, `${field}.${key}`);
  if (Number.isNaN(new Date(text).getTime())) {
    throw new Error(`AGENDALINK_INSTANT_UNREADABLE: ${field}.${key} is "${text}"`);
  }
  return text;
}

function itemOf(topic: Topic, number: string): AgendaLinkMinutesItem {
  return { number, title: topic.title, notes: topic.notes, motions: topic.motions };
}

export function decodeAgendaLinkMinutes(raw: unknown): AgendaLinkMinutes {
  const r = requireRecord(raw, "minutes");
  const id = requireString(r["id"], "minutes.id");
  const field = `minutes ${id}`;
  requireAgendaLinkNumbering(r, field);
  const scheduled = requireString(r["scheduleDate"], `${field}.scheduleDate`);
  const board = requireRecord(r["board"], `${field}.board`);
  const listed = agendaLinkSectionsOf(r, field);
  const topics = requireArrayOf(r["actionTopics"], `${field}.actionTopics`, topicOf);
  const sections: AgendaLinkMinutesSection[] = listed.map((section, index) => {
    const own = topics.filter((t) => t.bulk && t.sectionId === section.id);
    return {
      number: `${String(index + 1)}.`,
      title: section.title,
      notes: own.map((t) => t.notes).filter((notes) => notes !== "").join("\n"),
      motions: Object.freeze(own.flatMap((t) => t.motions)),
      items: Object.freeze(
        agendaLinkInPrintedOrder(
          topics.filter((t) => !t.bulk && t.sectionId === section.id),
          field,
          section,
        ).map((topic, place) => itemOf(topic, agendaLinkItemNumber(index, place, field, section))),
      ),
    };
  });

  const listedIds = new Set(listed.map((s) => s.id));
  const unlisted = new Map<string, Topic[]>();
  for (const topic of topics.filter((t) => !t.bulk && !listedIds.has(t.sectionId))) {
    unlisted.set(topic.sectionName, [...(unlisted.get(topic.sectionName) ?? []), topic]);
  }
  for (const [title, own] of unlisted) {
    sections.push({ number: "", title, notes: "", motions: Object.freeze([]), items: Object.freeze(own.map((t) => itemOf(t, ""))) });
  }
  return {
    id,
    date: agendaLinkScheduleDate(scheduled, `${field}.scheduleDate`),
    board: requireString(board["name"], `${field}.board.name`).trim(),
    scheduled,
    calledToOrder: instantOf(r, "startIso", field),
    adjourned: instantOf(r, "endIso", field),
    present: requireArrayOf(r["attended"], `${field}.attended`, memberOf),
    absent: requireArrayOf(board["absent"], `${field}.board.absent`, memberOf),
    sections: Object.freeze(sections),
  };
}

function roll(members: readonly AgendaLinkMember[]): string {
  return members.map((m) => (m.title === "" ? m.name : `${m.name}, ${m.title}`)).join("; ");
}

function motionLine(motion: AgendaLinkMotion): string {
  const who = [
    motion.movedBy === "" ? "" : `by ${motion.movedBy}`,
    motion.secondedBy === "" ? "" : `seconded by ${motion.secondedBy}`,
  ]
    .filter((part) => part !== "")
    .join(", ");
  const head = [motion.type, who].filter((part) => part !== "").join(" ");
  const result = motion.passed === null ? "no result recorded" : motion.passed ? "carried" : "failed";
  const tally = Object.values(AgendaLinkVoteKind)
    .map((kind) => {
      const members = motion.votes.filter((v) => v.vote === kind).map((v) => v.member);
      return members.length === 0 ? "" : `${kind}: ${members.join(", ")}.`;
    })
    .filter((part) => part !== "")
    .join(" ");
  return [`${head}; ${result}.`, motion.wording, tally].filter((part) => part !== "").join(" ");
}

function localTime(iso: string, date: string): string {
  const at = new Date(iso);
  const day = PACIFIC_DAY.format(at);
  return day === date ? PACIFIC_TIME.format(at) : `${PACIFIC_TIME.format(at)} on ${day}`;
}

function blockLines(heading: string, notes: string, motions: readonly AgendaLinkMotion[]): readonly string[] {
  return [heading, notes, ...motions.map(motionLine)].filter((line) => line !== "");
}

export function renderAgendaLinkMinutes(minutes: AgendaLinkMinutes): string {
  const head: string[] = [`${minutes.board}, ${minutes.scheduled}`];
  const stamps = [
    minutes.calledToOrder === null ? "" : `Called to order ${localTime(minutes.calledToOrder, minutes.date)}`,
    minutes.adjourned === null ? "" : `adjourned ${localTime(minutes.adjourned, minutes.date)}`,
  ].filter((part) => part !== "");
  if (stamps.length > 0) {
    head.push(`${stamps.join("; ")}.`);
  }
  if (minutes.present.length > 0) {
    head.push(`Present: ${roll(minutes.present)}.`);
    head.push(`Absent: ${minutes.absent.length === 0 ? "none" : roll(minutes.absent)}.`);
  }
  const blocks: string[] = [head.join("\n")];
  for (const section of minutes.sections) {
    blocks.push(blockLines(`${section.number} ${section.title}`.trim(), section.notes, section.motions).join("\n"));
    for (const item of section.items) {
      blocks.push(blockLines(`${item.number} ${item.title}`.trim(), item.notes, item.motions).join("\n"));
    }
  }
  return blocks.join("\n\n");
}
