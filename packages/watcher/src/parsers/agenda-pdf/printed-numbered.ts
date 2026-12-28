import type { ParsedAgendaItem } from "@councilalerts/civic-sources";

import { normaliseNumber } from "@councilalerts/civic-sources";

export function attachNumberedDocuments(
  printed: readonly ParsedAgendaItem[],
  numbered: readonly ParsedAgendaItem[],
): readonly ParsedAgendaItem[] {
  const printedOnce = new Map<string, number>();
  for (const item of printed) {
    const key = normaliseNumber(item.number);
    printedOnce.set(key, (printedOnce.get(key) ?? 0) + 1);
  }
  if (numbered.some((group) => printedOnce.get(normaliseNumber(group.number)) !== 1)) {
    return numbered;
  }
  const byNumber = new Map(numbered.map((group) => [normaliseNumber(group.number), group]));
  return printed.map((item) => {
    const group = byNumber.get(normaliseNumber(item.number));
    return group === undefined ? item : { ...item, attachments: [...item.attachments, ...group.attachments] };
  });
}
