import { isAdjournment, openingEntry, opensSessionText } from "../agenda-pdf/entries.js";
import { isAgendaHeadingText } from "../agenda-pdf/labels.js";
import { readPrintedNotice, readPrintedSitting } from "../agenda-pdf/printed-notice.js";
import type { ParsedAgendaItem, ParsedAttachment, MeetingType } from "@councilalerts/civic-sources";
import type { WordDocument, WordLink, WordParagraph } from "./document.js";

export interface WordAgenda {

  readonly items: readonly ParsedAgendaItem[];

  readonly links: readonly WordLink[] | null;

  readonly notice: MeetingType | null;

  readonly sitting: MeetingType | null;
}

interface WordHeading {

  readonly index: number;

  readonly paragraph: WordParagraph;
}

function isHeadingParagraph(paragraph: WordParagraph): boolean {
  return paragraph.bold && paragraph.links.length === 0 && isAgendaHeadingText(paragraph.text);
}

function agendaEnd(headings: readonly WordHeading[]): number | null {
  let end: number | null = null;
  for (const heading of headings) {
    if (isAdjournment(heading.paragraph.text)) {
      end = heading.index;
    } else if (opensSessionText(heading.paragraph.text)) {
      end = null;
    }
  }
  return end;
}

export function itemizeWordAgenda(
  document: WordDocument,
  buildAttachment: (href: string, text: string) => ParsedAttachment,
): WordAgenda {
  const { paragraphs } = document;
  const headings = paragraphs.flatMap((paragraph, index): readonly WordHeading[] =>
    isHeadingParagraph(paragraph) ? [{ index, paragraph }] : [],
  );
  const opener = openingEntry(headings.map((heading) => heading.paragraph.text));
  const opening = headings.findIndex((heading) => opener.test(heading.paragraph.text));
  const agendaHeadings = opening === -1 ? [] : headings.slice(opening);
  const end = agendaEnd(agendaHeadings);
  const itemHeadings = end === null ? agendaHeadings : agendaHeadings.filter((heading) => heading.index <= end);
  const items = itemHeadings.map((heading, at): ParsedAgendaItem => {
    const following = itemHeadings[at + 1];
    const next = heading.index === end || following === undefined ? (end ?? paragraphs.length - 1) + 1 : following.index;
    const own = paragraphs.slice(heading.index, next);
    const body = own.slice(1).map((paragraph) => paragraph.text);
    return {
      number: "",
      title: heading.paragraph.text,
      section: null,
      action: null,
      description: body.length === 0 ? null : body.join(" "),
      attachments: own.flatMap((paragraph) => paragraph.links.map((link) => buildAttachment(link.url, link.text))),
    };
  });
  return Object.freeze({
    items: Object.freeze(items),
    links: document.fieldLinks ? null : Object.freeze(paragraphs.flatMap((paragraph) => paragraph.links)),
    notice: readPrintedNotice(paragraphs.map((paragraph) => paragraph.text)),
    sitting: readPrintedSitting(paragraphs.map((paragraph) => paragraph.text)),
  });
}
