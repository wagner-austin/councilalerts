import type { RegisteredBody } from "./body.js";

export interface BodyKey {

  readonly jurisdiction: string;

  readonly body: string;
}

export function listUnpolledBodies(registry: readonly RegisteredBody[]): readonly BodyKey[] {
  return Object.freeze(
    registry
      .filter((body) => body.unpolledBecause !== undefined)
      .map(({ jurisdiction, body }): BodyKey => Object.freeze({ jurisdiction, body })),
  );
}

export function listUnpolledBodyViolations(body: RegisteredBody): readonly string[] {
  if (body.unpolledBecause === undefined) {
    return [];
  }
  const slug = `${body.jurisdiction}.${body.body}`;
  const violations: string[] = [];
  if (body.unpolledBecause.trim() === "") {
    violations.push(`${slug}: unpolledBecause is empty; say why no watcher reads the body.`);
  }
  const watchers = [...(body.meetingSources ?? []), ...(body.documentSources ?? [])].map((seed) => seed.watcherName);
  if (watchers.length > 0) {
    violations.push(`${slug}: unpolledBecause is set and yet it declares watcher(s) ${watchers.join(", ")}; drop one of the two.`);
  }
  if (body.dissolvedOn !== undefined) {
    violations.push(`${slug}: dissolvedOn says already why no watcher reads the body; drop unpolledBecause.`);
  }
  return Object.freeze(violations);
}
