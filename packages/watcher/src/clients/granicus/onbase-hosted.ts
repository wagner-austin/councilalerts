import { createRealOnBaseClient } from "../onbase/factory.js";
import { OnBaseDocumentType } from "../onbase/download.js";
import { parseOnBaseOutlineHtml } from "../onbase/agenda-item.js";
import { resolveOnBaseAgendaItems } from "../onbase/agenda-items.js";
import { requireOk } from "../require-ok.js";
import { STEALTH_USER_AGENT, type HttpClient } from "@councilalerts/shared";

import type { ResolvedAgenda } from "./resolved-agenda.js";
import { NO_UNPLACED_TITLES } from "./constants.js";
import { EMPTY_TEMPLATE_PATH, NO_AGENDA } from "./empty-agenda.js";

const VIEW_MEETING_PATH = /^\/OnBaseAgendaOnline([A-Za-z0-9]*)\/Meetings\/ViewMeeting$/;

const AGENDA_FILE_NAME = "Agenda.pdf";

export async function resolveOnBaseHostedAgenda(
  client: HttpClient,
  city: string,
  agendaUrl: string | null,
): Promise<ResolvedAgenda> {
  if (agendaUrl === null) {
    return NO_AGENDA;
  }
  const landed = requireOk(await client.get(agendaUrl), "GRANICUS_ONBASE_HTTP: AgendaViewer fetch failed", agendaUrl);
  const final = new URL(landed.url);
  if (final.pathname === EMPTY_TEMPLATE_PATH) {
    return NO_AGENDA;
  }
  const match = VIEW_MEETING_PATH.exec(final.pathname);
  if (match === null) {
    throw new Error(`GRANICUS_ONBASE_UNRECOGNISED: ${agendaUrl} landed on ${landed.url}`);
  }

  const instanceCode = String(match[1]);
  const id = final.searchParams.get("id");
  if (id === null || !/^\d+$/.test(id)) {
    throw new Error(`GRANICUS_ONBASE_UNRECOGNISED: ${agendaUrl} landed on a meeting page with no id, ${landed.url}`);
  }
  const meetingId = Number(id);
  const onbase = createRealOnBaseClient(final.origin, city, STEALTH_USER_AGENT, client);
  const outline = parseOnBaseOutlineHtml(
    await onbase.getAgendaHtml({ meetingId, instanceCode, doctype: OnBaseDocumentType.Agenda }),
  );
  const { items, unplaced } = await resolveOnBaseAgendaItems(outline, meetingId, onbase, instanceCode);
  const agenda = new URL(
    `/OnBaseAgendaOnline${instanceCode.toUpperCase()}/Documents/DownloadFileBytes/${AGENDA_FILE_NAME}`,
    final.origin,
  );
  agenda.searchParams.set("documentType", String(OnBaseDocumentType.Agenda));
  agenda.searchParams.set("meetingId", String(meetingId));

  return Object.freeze({
    items,
    extractableAgendaUrl: agenda.toString(),
    documents: unplaced === null ? null : Object.freeze(items.flatMap((item) => item.attachments)),
    unplacedTitles: unplaced ?? NO_UNPLACED_TITLES,
    notice: null,

    sitting: null,
    presentation: false,
  });
}
