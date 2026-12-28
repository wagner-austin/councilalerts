import type {
  ItemFailure,
  ItemsActionFn,
  MeetingFailure,
} from "../actions/types/index.js";
import type { UnresolvedMeeting } from "./unresolved.js";
import { formatUnresolvedMeetings } from "./unresolved.js";

export function aggregateItemFailures(
  actionResults: readonly Awaited<ReturnType<ItemsActionFn>>[],
): readonly ItemFailure[] {
  const flat: ItemFailure[] = [];
  for (const result of actionResults) {
    for (const failure of result.failures) {
      flat.push(failure);
    }
  }
  return Object.freeze(flat);
}

export function formatPerItemFailures(
  failures: readonly ItemFailure[],
): string {
  if (failures.length === 0) {
    return "";
  }
  const noun = failures.length === 1 ? "item" : "items";

  const lines = failures.map((f) =>
    f.itemKey === null
      ? ` - ${f.itemTitle}: ${f.error}`
      : ` - ${f.itemKey} (${f.itemTitle}): ${f.error}`,
  );
  return `${String(failures.length)} ${noun} failed:\n${lines.join("\n")}`;
}

export function formatPerMeetingFailures(
  failures: readonly MeetingFailure[],
): string {
  if (failures.length === 0) return "";
  const noun = failures.length === 1 ? "meeting" : "meetings";

  const lines = failures.map(
    (f) =>
      ` - ${f.terminal ? "[TERMINAL, will not retry] " : ""}${f.fingerprint} (${f.jurisdiction}.${f.bodySlug} / ${f.date} / ${f.name}): ${f.error}`,
  );
  return `${String(failures.length)} ${noun} failed:\n${lines.join("\n")}`;
}

export function formatRunFailures(
  itemFailures: readonly ItemFailure[],
  meetingFailures: readonly MeetingFailure[],
  unresolvedMeetings: readonly UnresolvedMeeting[],
): string {
  const sections: string[] = [];
  const meetingSection = formatPerMeetingFailures(meetingFailures);
  if (meetingSection.length > 0) {
    sections.push(meetingSection);
  }
  const itemSection = formatPerItemFailures(itemFailures);
  if (itemSection.length > 0) {
    sections.push(itemSection);
  }

  const unresolvedSection = formatUnresolvedMeetings(unresolvedMeetings);
  if (unresolvedSection.length > 0) {
    sections.push(unresolvedSection);
  }
  return sections.join("\n");
}
