import { extractIsoDates } from "./minutes-file-dates.js";
import { requireIndex } from "@councilalerts/shared";

const TITLE_BLOCK = /^Minutes for the [^\r\n]{1,100}\bMeeting[ \t]*\r?\n[^\r\n]{1,180}\r?\n([^\r\n]{1,160})\r?\nRoll Call:[ \t]*(?:\(The following members were in attendance\)|[A-Z][A-Za-z'-]+(?:,[ \t]+[A-Z][A-Za-z'-]+)+)/gim;
const DATE_START = /^(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+(?:19|20)\d{2}\b/i;

export function minutesTitleBlockDates(text: string): readonly string[] {
  const dates = new Set<string>();
  for (const match of text.matchAll(TITLE_BLOCK)) {
    const line = requireIndex(match, 1, "minutes title date");
    if (!DATE_START.test(line)) continue;
    for (const date of extractIsoDates(line)) dates.add(date);
  }
  return [...dates];
}
