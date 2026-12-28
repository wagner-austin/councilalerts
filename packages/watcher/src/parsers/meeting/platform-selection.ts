import { isBeforeArchiveFloor } from "../archive-floor.js";

export interface PlatformSelectionRules<T> {
  readonly floor: string | null;
  readonly known: ReadonlySet<string>;
  readonly dateOf: (entry: T) => string;

  readonly membersOf: (entry: T) => readonly string[];

  readonly reread: (entry: T) => boolean;
}

export function selectPlatformEntries<T>(
  entries: readonly T[],
  rules: PlatformSelectionRules<T>,
): readonly T[] {
  return entries.filter((entry) => {
    const date = rules.dateOf(entry);
    if (date !== "" && isBeforeArchiveFloor(date, rules.floor)) return false;
    return !rules.membersOf(entry).some((member) => rules.known.has(member)) || rules.reread(entry);
  });
}
