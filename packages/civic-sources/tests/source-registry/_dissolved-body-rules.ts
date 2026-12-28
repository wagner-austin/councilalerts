import type { RegisteredBody } from "../../src/source-registry/types/body.js";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function listDissolvedBodyViolations(
  body: RegisteredBody,
): readonly string[] {
  const dissolvedOn = body.dissolvedOn;
  if (dissolvedOn === undefined) {
    return [];
  }
  const slug = `${body.jurisdiction}.${body.body}`;
  const violations: string[] = [];
  const parsed = new Date(`${dissolvedOn}T00:00:00Z`);
  if (
    !ISO_DATE_PATTERN.test(dissolvedOn) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== dissolvedOn
  ) {
    violations.push(
      `${slug}: dissolvedOn ${JSON.stringify(dissolvedOn)} is not a calendar date in YYYY-MM-DD form; ` +
        `mtg_bodies.dissolved_on must carry it as a DATE.`,
    );
  }
  const watchers = [
    ...(body.meetingSources ?? []),
    ...(body.documentSources ?? []),
  ].map((seed) => seed.watcherName);
  if (watchers.length > 0) {
    violations.push(
      `${slug}: declared dissolved on ${dissolvedOn} but still declares ` +
        `watcher(s) ${watchers.join(", ")}; a dissolved body's archive is ` +
        `finished, so remove them (and emit the alignment migration) or ` +
        `drop dissolvedOn.`,
    );
  }
  return Object.freeze(violations);
}
