import { type PdfOutlineEntry, requireIndex, requireMatchGroup } from "@councilalerts/shared";
import {
  meetingMinutesTitle,
  minutesOpenedOn,
  minutesSessionOpenedOn,
  opensOnMinutes,
} from "./minutes-spans.js";
import { boundApprovedMinutes } from "./packet-minutes-bounds.js";
import type { OpenedDocument } from "./packet-minutes-bounds.js";
import { resolutionOutline } from "./packet-resolutions.js";

const HEADING_WINDOW = 600;

const REPORT_HEADINGS: readonly RegExp[] = [
  /\b(?:staff|agenda|item)\s+report\b/i,
  /\breport\s+to\s+(?:the\s+)?(?:city\s+)?council\b/i,

  /\bcouncil(?:\s*[/I]\s*agency)?\s+action\s+request\b/i,
  /\bTO:[\s\S]{1,400}?\bFROM:/,

  /\bAgenda\s+Date\s*:[\s\S]{1,200}?\bSUBJECT\s*:/i,
];

export function opensLikeReport(text: string): boolean {
  const opening = text.slice(0, HEADING_WINDOW);
  return !opensOnMinutes(text) && REPORT_HEADINGS.some((heading) => heading.test(opening));
}

const REPORT_ITEM_NUMBER = /\bITEM\s+(?:NUMBER|NO\.?)\s*:?\s*(\d{1,2}[A-Z]?(?:\.\d{1,2})*)(?![\w.])/i;

const REPORT_SUBJECT = /\bSUBJECT\s*:\s*(?=\S)/i;

const AFTER_SUBJECT =
  /\s(?:EXECUTIVE\s+SUMMARY|SUMMARY|RECOMMENDATIONS?|RECOMMENDED\s+ACTIONS?|BACKGROUND|DISCUSSION|[Tt]hree-[Yy]ear\s+[Ss]trategic\s+[Gg]oals)\b/;

const NUMBERED_ACTIONS = /^1\.\s+(?=[\s\S]*\s2\.\s)/;

const MAX_SUBJECT_TITLE = 600;

const CONTINUATION_PAGE = /\bPage\s+(?:[2-9]|[1-9]\d{1,2})\b/i;

const CONTINUATION_WINDOW = 250;

export function reportOutline(pages: ReadonlyMap<number, string>, minutesDays: ReadonlySet<string>): readonly PdfOutlineEntry[] {
  const opened = [...pages]
    .sort(([a], [b]) => a - b)
    .flatMap(([pageNumber, text]): readonly OpenedDocument[] => {
      const report = opensLikeReport(text);

      const day = minutesOpenedOn(text, minutesDays) ?? (report ? null : minutesSessionOpenedOn(text, minutesDays));
      if (day !== null) {
        return [{ title: meetingMinutesTitle(day), pageNumber, day }];
      }
      return report && !CONTINUATION_PAGE.test(text.slice(0, CONTINUATION_WINDOW))
        ? [{ title: reportTitle(text, pageNumber), pageNumber, day: null }]
        : [];
    });
  return boundApprovedMinutes(opened, pages);
}

export function unbookmarkedOutline(pages: ReadonlyMap<number, string>, minutesDays: ReadonlySet<string>): readonly PdfOutlineEntry[] {
  const opened = reportOutline(pages, minutesDays);
  return opened.length > 0 ? opened : resolutionOutline(pages);
}

function reportTitle(text: string, pageNumber: number): string {
  const opening = text.slice(0, HEADING_WINDOW);
  const number = REPORT_ITEM_NUMBER.exec(opening);
  const label = REPORT_SUBJECT.exec(opening);

  const parts = [
    ...(number === null ? [] : [requireMatchGroup(number, 1)]),
    ...(label === null
      ? []
      : [
        requireIndex(text.slice(label.index + label[0].length).split(AFTER_SUBJECT), 0, "report subject")
          .trim()
          .replace(NUMBERED_ACTIONS, "")
          .slice(0, MAX_SUBJECT_TITLE),
      ]),
  ];
  return parts.length === 0 ? `Report, page ${String(pageNumber)}` : parts.join(" - ");
}
