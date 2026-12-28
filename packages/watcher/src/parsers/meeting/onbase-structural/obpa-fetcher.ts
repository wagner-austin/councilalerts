import type { OnBaseAdvancedSearchHit } from "../../../clients/onbase/advanced.js";
import type { OnBaseClient } from "../../../clients/onbase/client.js";
import { obpaDownloadUrl, obpaPrintedDate, sweepObpaArchive } from "../../obpa-archive.js";
import type { OnBaseMeetingRaw } from "./pure-helpers.js";

const OBPA_DOC_TYPE_AGENDAS = 102;

const OBPA_DOC_TYPE_MINUTES = 221;

const OBPA_DATE_REGEX =
  /MEETING(?:\s+DATE)?:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i;

export function extractObpaDate(name: string): string {
  return obpaPrintedDate(OBPA_DATE_REGEX, name);
}

export function extractObpaMeetingName(name: string): string {
  const idx = name.indexOf(" - MEETING:");
  if (idx === -1) return name;
  return name.slice(0, idx);
}

const OBPA_GENERIC_NAME_TOKENS: ReadonlySet<string> = new Set([
  "IRVINE", "CITY", "OF", "AND", "THE", "A",
  "COMMITTEE", "COMMISSION", "BOARD", "ADVISORY", "PROJECT",
  "MEETING", "REGULAR", "SPECIAL", "ADJOURNED", "CANCELED",
  "CANCELLED", "TO", "FROM", "ITEM", "NO", "WITH",
]);

function obpaNameTokens(value: string): readonly string[] {
  return value
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((t) => t.length > 0);
}

export function obpaAgencyDistinctiveTokens(
  agency: string,
): readonly string[] {
  const all = obpaNameTokens(agency);
  const distinctive = all.filter((t) => !OBPA_GENERIC_NAME_TOKENS.has(t));
  return distinctive.length > 0 ? distinctive : all;
}

export function obpaMeetingNameMatchesAgency(
  agency: string,
  meetingName: string,
): boolean {
  const want = obpaAgencyDistinctiveTokens(agency);
  const have = new Set(obpaNameTokens(meetingName));
  return want.some((t) => have.has(t));
}

export function formatObpaRejectionWarning(
  agency: string,
  date: string,
  meetingName: string,
): string {
  return (
    `OnBase OBPA sweep: rejecting ${JSON.stringify(date)} ` +
    `${JSON.stringify(meetingName)} — its committee name shares no ` +
    `distinctive token with the requested agency ${JSON.stringify(agency)} ` +
    `(distinctive: ${obpaAgencyDistinctiveTokens(agency).join(",")}). ` +
    `The OBPA search is relevance-ranked full text and its hits carry no ` +
    `agency field, so a foreign document can rank in; if this name IS ` +
    `this body (a rename), widen the agency declaration rather than ` +
    `removing this guard.`
  );
}

export async function fetchObpaArchiveMeetings(
  onbaseClient: OnBaseClient,
  baseUrl: string,
  currentYear: number,
  agency: string,
): Promise<readonly OnBaseMeetingRaw[]> {

  const query = { searchText: agency.toLowerCase().slice(0, 20), agency };
  const [agendaHits, minutesHits] = await Promise.all([
    sweepObpaArchive(onbaseClient, { ...query, docTypeId: OBPA_DOC_TYPE_AGENDAS }, currentYear),
    sweepObpaArchive(onbaseClient, { ...query, docTypeId: OBPA_DOC_TYPE_MINUTES }, currentYear),
  ]);

  const byDate = new Map<string, {
    meetingName: string;
    agendaDownloadUrl: string | null;
    minutesDownloadUrl: string | null;
  }>();

  for (const hit of agendaHits) {
    foldHitIntoDateGroup(byDate, hit, baseUrl, "agenda");
  }
  for (const hit of minutesHits) {
    foldHitIntoDateGroup(byDate, hit, baseUrl, "minutes");
  }

  const result: OnBaseMeetingRaw[] = [];
  let nextId = -1;
  for (const [date, entry] of byDate) {

    if (!obpaMeetingNameMatchesAgency(agency, entry.meetingName)) {
      console.warn(formatObpaRejectionWarning(agency, date, entry.meetingName));
      continue;
    }
    result.push({
      meetingId: nextId--,
      agendaViewUrl: null,
      agendaDownloadUrl: entry.agendaDownloadUrl,
      agendaFilename: null,
      minutesDownloadUrl: entry.minutesDownloadUrl,
      meetingName: entry.meetingName,
      meetingDate: date,

      meetingTypeName: null,
    });
  }
  result.sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));
  return Object.freeze(result);
}

function foldHitIntoDateGroup(
  byDate: Map<string, {
    meetingName: string;
    agendaDownloadUrl: string | null;
    minutesDownloadUrl: string | null;
  }>,
  hit: OnBaseAdvancedSearchHit,
  baseUrl: string,
  artifact: "agenda" | "minutes",
): void {
  const date = extractObpaDate(hit.name);
  if (date.length === 0) return;
  let entry = byDate.get(date);
  if (entry === undefined) {
    entry = {
      meetingName: extractObpaMeetingName(hit.name),
      agendaDownloadUrl: null,
      minutesDownloadUrl: null,
    };
    byDate.set(date, entry);
  }
  if (artifact === "agenda") {
    if (entry.agendaDownloadUrl === null) {
      entry.agendaDownloadUrl = obpaDownloadUrl(baseUrl, hit.documentId);
    }
  } else {
    if (entry.minutesDownloadUrl === null) {
      entry.minutesDownloadUrl = obpaDownloadUrl(baseUrl, hit.documentId);
    }
  }
}
