import type { ParsedMeeting } from "@councilalerts/civic-sources";

const CANCELED_PATTERN: RegExp = /cancel/i;

export function checkZeroItemsAfterIngest(
  meetings: readonly ParsedMeeting[],
  agendaItemsInserted: number,
  warn: (msg: string) => void,
): void {
  if (agendaItemsInserted > 0) return;
  const nonCanceled = meetings.filter(
    (m) => !CANCELED_PATTERN.test(m.name) && m.agendaExtractUrl === null,
  );
  if (nonCanceled.length === 0) return;
  const withVideo = nonCanceled.filter((m) => m.videoUrl !== null);
  const first = withVideo[0];
  if (first !== undefined) {
    warn(
      `[ingest_meeting] ${String(withVideo.length)} non-canceled meetings with video but 0 agenda items ingested. ` +
        `Body: ${first.bodySlug}. Possible parser bug — check item extraction for this platform.`,
    );
  }
}

export function checkRenamedInPlace(
  renamedCount: number,
  meetings: readonly ParsedMeeting[],
  notify: (msg: string) => void,
): void {
  if (renamedCount === 0) return;
  const first = meetings[0];
  const bodyHint = first !== undefined ? first.bodySlug : "<unknown>";
  notify(
    `[ingest_meeting] rename-in-place detected: ${String(renamedCount)} ` +
      "meeting(s) with a notice's name and agenda items kept as real meetings " +
      "this run (revision workflow — Granicus-style 'REVISED AGENDA - ' prefix " +
      `or equivalent). Body: ${bodyHint}. Reconcile will UPDATE agenda-item ` +
      "titles + record the new fingerprint in watcher_seen.",
  );
}
