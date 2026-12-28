import { TAB_GAP_FRACTION } from "./lines.js";
import type { AgendaPdfSegment } from "./lines.js";

const RUN_IN_LABEL = /:$/;

const LIST_ENUMERATOR = /^\(?(?:\d{1,2}|[a-z])\)$/;

export function isTabbedTitle(parts: readonly AgendaPdfSegment[], height: number): boolean {
  const [first, second] = parts;
  return (
    parts.length === 2 &&
    first !== undefined &&
    second !== undefined &&
    !RUN_IN_LABEL.test(first.text) &&
    !LIST_ENUMERATOR.test(first.text) &&
    second.left - first.right > TAB_GAP_FRACTION * height
  );
}

export function titleParts(
  first: AgendaPdfSegment,
  after: string | undefined,
  others: readonly AgendaPdfSegment[],
): readonly AgendaPdfSegment[] {
  const own = after === undefined ? [] : [{ left: first.left, right: first.right, text: after }];
  return [...own, ...others].filter((part) => part.text.length > 0);
}

export function titleText(parts: readonly AgendaPdfSegment[]): string {
  return parts.map((part) => part.text).join(" ");
}
