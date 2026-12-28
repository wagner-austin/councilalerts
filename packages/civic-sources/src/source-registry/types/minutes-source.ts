import type { PlatformKeyType } from "@councilalerts/shared";
import type { RegisteredBody } from "./body.js";

export function minutesDeferToForWatcher(
  registry: readonly RegisteredBody[],
  watcherName: string,
): PlatformKeyType | null {
  for (const body of registry) {
    const sources = body.meetingSources ?? [];
    if (sources.some((source) => source.watcherName === watcherName)) {
      const owner = body.minutesSource;
      return owner === undefined || owner.watcherName === watcherName ? null : owner.keyType;
    }
  }
  return null;
}

export function listMinutesSourceViolations(body: RegisteredBody): readonly string[] {

  if (body.ingestionTier === "schedule") {
    return Object.freeze([]);
  }
  const key = `${body.jurisdiction}.${body.body}`;
  const names = (body.meetingSources ?? []).map((source) => source.watcherName);
  const owner = body.minutesSource;
  if (owner === undefined) {
    return names.length < 2
      ? []
      : [
        `${key}: its ${String(names.length)} meeting sources (${names.join(", ")}) declare no ` +
            `minutesSource, so each poll rewrites a meeting both list with that source's minutes. ` +
            `Name the source that posts the body's own minutes, with the key type it writes and ` +
            `what was measured.`,
      ];
  }
  const named =
    names.length < 2
      ? [
        `${key}: minutesSource names ${owner.watcherName}, but the body has ` +
            `${String(names.length)} meeting source(s) and no other source to defer to it.`,
      ]
      : names.includes(owner.watcherName)
        ? []
        : [`${key}: minutesSource names ${owner.watcherName}, which is not one of its meeting sources (${names.join(", ")}).`];
  const evidenced =
    owner.evidence.trim() === ""
      ? [`${key}: minutesSource names ${owner.watcherName} with no evidence of which source posts the body's own minutes.`]
      : [];
  return [...named, ...evidenced];
}

export function assertMinutesSourceDeclared(body: RegisteredBody): void {
  const violations = listMinutesSourceViolations(body);
  if (violations.length > 0) {
    throw new Error(`assertMinutesSourceDeclared: ${violations.join("\n")}`);
  }
}
