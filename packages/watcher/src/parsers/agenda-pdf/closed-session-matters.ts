import type { AgendaPdfLine } from "./lines.js";
import { startsParagraph } from "./line-neighbours.js";

export interface ClosedSessionMatter {

  readonly title: string;

  readonly firstLine: number;

  readonly titleEnd: number;
}

const CLOSED_SESSION_STATUTE = /\b(?:Government|Gov\.?)\s+Code\s+(?:section|sec\.|§)\s*(?:54954\.5|54956\.\d+|54957(?:\.\d+)?)(?!\d)/i;

const SENTENCE_END = /\.(?=\s+[A-Z]|\s*$)/;

const CALLS_SPECIAL_MEETING = /\bspecial meeting\b.*\bis hereby called\b/i;

export function closedSessionMatters(lines: readonly AgendaPdfLine[]): readonly ClosedSessionMatter[] {
  const read: { readonly matter: ClosedSessionMatter; readonly call: boolean }[] = [];
  let first = 0;
  for (let index = 1; index <= lines.length; index += 1) {
    if (index < lines.length && !startsParagraph(lines, index)) {
      continue;
    }
    const matter = paragraphMatter(lines, first, index - 1);
    if (matter !== null) {
      const text = lines.slice(first, index).map((line) => line.text.trim()).join(" ");
      read.push({ matter, call: CALLS_SPECIAL_MEETING.test(text) });
    }
    first = index;
  }
  const own = read.filter((paragraph) => !paragraph.call);
  return (own.length > 0 ? own : read).map((paragraph) => paragraph.matter);
}

function paragraphMatter(lines: readonly AgendaPdfLine[], first: number, last: number): ClosedSessionMatter | null {
  const texts = lines.slice(first, last + 1).map((line) => line.text.trim());
  const text = texts.join(" ");
  const cited = CLOSED_SESSION_STATUTE.exec(text);
  if (cited === null) {
    return null;
  }
  const afterCitation = cited.index + cited[0].length;
  const end = text.slice(afterCitation).search(SENTENCE_END);
  const titleLength = end < 0 ? text.length : afterCitation + end + 1;
  let consumed = 0;
  let titleEnd = first;
  for (const [offset, line] of texts.entries()) {
    titleEnd = first + offset;
    consumed += line.length + 1;
    if (consumed > titleLength) {
      break;
    }
  }
  return { title: text.slice(0, titleLength), firstLine: first, titleEnd };
}
