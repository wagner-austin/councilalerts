import type { PlatformKey } from "@councilalerts/shared";

import { parseAgendaLinkAgendaKey } from "./agendalink/urls.js";
import { parseDestinyAgendaFolderPrefix } from "./destiny/urls.js";
import { parseGranicusAgendaKeys } from "./granicus/urls.js";
import { parseLaserficheDocIdParam } from "./laserfiche-portal/urls.js";
import { parseLegistarAgendaKey } from "./legistar/urls.js";
import { parseOnBaseAgendaKey } from "./onbase/urls.js";
import { parsePrimeGovMeetingTemplateParam } from "./primegov/urls.js";
import { parseQuestysAgendaFolderPrefix } from "./questys/urls.js";

interface AgendaUrlQueryParamHint {
  readonly paramName: string;
  readonly paramValue: string;
}

interface AgendaDocumentLinkHints {
  readonly platformKeys: readonly PlatformKey[];
  readonly agendaUrlQueryParams: readonly AgendaUrlQueryParamHint[];
  readonly attachmentUrlPrefixes: readonly string[];
}

export function extractAgendaDocumentLinkHints(
  url: string,
): AgendaDocumentLinkHints {
  const platformKeys: PlatformKey[] = [...parseGranicusAgendaKeys(url)];
  const agendaLinkKey = parseAgendaLinkAgendaKey(url);
  if (agendaLinkKey !== null) platformKeys.push(agendaLinkKey);
  const legistarKey = parseLegistarAgendaKey(url);
  if (legistarKey !== null) platformKeys.push(legistarKey);
  const onBaseKey = parseOnBaseAgendaKey(url);
  if (onBaseKey !== null) platformKeys.push(onBaseKey);

  const agendaUrlQueryParams: AgendaUrlQueryParamHint[] = [];
  const primeGovParam = parsePrimeGovMeetingTemplateParam(url);
  if (primeGovParam !== null) agendaUrlQueryParams.push(primeGovParam);
  const laserficheParam = parseLaserficheDocIdParam(url);
  if (laserficheParam !== null) agendaUrlQueryParams.push(laserficheParam);

  const attachmentUrlPrefixes: string[] = [];
  const questysPrefix = parseQuestysAgendaFolderPrefix(url);
  if (questysPrefix !== null) attachmentUrlPrefixes.push(questysPrefix);
  const destinyPrefix = parseDestinyAgendaFolderPrefix(url);
  if (destinyPrefix !== null) attachmentUrlPrefixes.push(destinyPrefix);

  return Object.freeze({
    platformKeys: Object.freeze(platformKeys),
    agendaUrlQueryParams: Object.freeze(agendaUrlQueryParams),
    attachmentUrlPrefixes: Object.freeze(attachmentUrlPrefixes),
  });
}
