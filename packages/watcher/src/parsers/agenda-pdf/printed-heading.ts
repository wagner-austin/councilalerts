import { meetingTypeNamed, extractIsoDates } from "@councilalerts/civic-sources";
import type { AgendaPdfLine } from "./lines.js";
import { collapseWhitespace } from "../../clients/printed-text.js";

const TITLE_WINDOW = 8;

export function printedSessionHeading(lines: readonly AgendaPdfLine[]): string | null {
  for (const line of lines.slice(0, TITLE_WINDOW)) {
    const text = collapseWhitespace(line.text);
    if (meetingTypeNamed(text) !== null && extractIsoDates(text).length === 0) {
      return text;
    }
  }
  return null;
}
