import { AgendaLabelKind, LETTER_BASE } from "./labels.js";
import type { AgendaLabel } from "./labels.js";

export function letterLabelFromRoman(label: AgendaLabel): AgendaLabel {
  const capital = label.printed.slice(0, -1);
  if (label.kind !== AgendaLabelKind.Roman || capital.length !== 1) {
    throw new Error(`AGENDA_LABEL_NOT_SINGLE_ROMAN: ${label.printed}`);
  }
  return {
    ...label,
    kind: AgendaLabelKind.Letter,
    family: AgendaLabelKind.Letter,
    value: capital.charCodeAt(0) - LETTER_BASE,
    path: [],
  };
}

export function numberLabelFromMisreadFive(label: AgendaLabel): AgendaLabel {
  if (label.kind !== AgendaLabelKind.Letter || label.printed !== "S.") {
    throw new Error(`AGENDA_LABEL_NOT_MISREAD_FIVE: ${label.printed}`);
  }
  return {
    ...label,
    kind: AgendaLabelKind.Number,
    family: AgendaLabelKind.Number,
    value: 5,
    path: [5],
    printed: "5.",
  };
}
