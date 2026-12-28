import { requireNullableCalendarDate } from "@councilalerts/shared";
import type { RegisteredBody } from "./body.js";

export const SCORECARD_FLOOR_DATE = "2020-01-01";

export function archiveFloorDateForWatcher(
  registry: readonly RegisteredBody[],
  watcherName: string,
): string | null {
  for (const body of registry) {
    for (const source of body.meetingSources ?? []) {
      if (source.watcherName === watcherName) {
        return requireNullableCalendarDate(
          body.archiveFloorDate ?? null,
          `${body.jurisdiction}.${body.body} archiveFloorDate`,
        );
      }
    }
  }
  return null;
}
