import type { AgendaPdfLine } from "../../../src/parsers/agenda-pdf/lines.js";

export interface SegmentSpec {
  readonly left: number;
  readonly text: string;
}

export interface LineSpec {

  readonly y: number;

  readonly segments: readonly SegmentSpec[];

  readonly page?: number;

  readonly height?: number;

  readonly firstFont?: string;

  readonly lastFont?: string;
}

const CHARACTER_WIDTH = 6;

export function agendaLine(spec: LineSpec): AgendaPdfLine {
  const height = spec.height ?? 12;
  const segments = spec.segments.map((segment) => ({
    left: segment.left,
    right: segment.left + (CHARACTER_WIDTH * height * segment.text.length) / 12,
    text: segment.text,
  }));
  const first = segments[0];
  const last = segments[segments.length - 1];
  return {
    pageNumber: spec.page ?? 1,
    pageHeight: 792,
    pageWidth: 612,
    y: spec.y,
    height,
    left: first === undefined ? 0 : first.left,
    right: last === undefined ? 0 : last.right,
    segments,
    text: segments.map((segment) => segment.text).join(" "),
    firstFont: spec.firstFont ?? "body",
    lastFont: spec.lastFont ?? "body",
    links: [],
  };
}

export function textLine(y: number, left: number, text: string, page = 1): AgendaPdfLine {
  return agendaLine({ y, segments: [{ left, text }], page });
}
