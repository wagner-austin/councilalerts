import { NO_AGENDA_DOCUMENTS, NO_UNPLACED_TITLES } from "./constants.js";
import type { ResolvedAgenda } from "./resolved-agenda.js";

export const EMPTY_TEMPLATE_PATH = "/panes/EmptyTemplate.php";

export const NO_AGENDA: ResolvedAgenda = Object.freeze({
  items: Object.freeze([]),
  extractableAgendaUrl: null,
  documents: NO_AGENDA_DOCUMENTS,
  unplacedTitles: NO_UNPLACED_TITLES,
  notice: null,
  sitting: null,
  presentation: false,
});
