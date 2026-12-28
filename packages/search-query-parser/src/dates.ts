import { fullYear, joinIsoDate, requireMonthNumber } from "@councilalerts/shared";

export const SORT_HINT_STOPWORDS: ReadonlySet<string> = new Set([
  "recent",
  "latest",
  "newest",
  "last",
]);

const ISO_DATE_PATTERN: RegExp = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/;

const US_DATE_PATTERN: RegExp =
  /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})\b/;

const VERBAL_DATE_PATTERN: RegExp =
  /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i;

interface DateMatch {
  readonly iso: string;
  readonly start: number;
  readonly end: number;
}

export interface _Exec3Result {
  readonly groups: readonly [string, string, string];
  readonly matched: string;
  readonly index: number;
}

export function _execAndDecode3(
  re: RegExp,
  input: string,
): _Exec3Result | undefined {
  let result: _Exec3Result | undefined;

  input.replace(
    re,
    function (...args: readonly unknown[]): string {
      const substring = args[0];
      const g1 = args[1];
      const g2 = args[2];
      const g3 = args[3];
      if (
        typeof substring === "string" &&
        typeof g1 === "string" &&
        typeof g2 === "string" &&
        typeof g3 === "string"
      ) {

        const offset = Number(args[args.length - 2]);
        result = {
          groups: [g1, g2, g3],
          matched: substring,
          index: offset,
        };
      }

      return "";
    },
  );
  return result;
}

export function extractDate(raw: string): DateMatch | undefined {
  const iso = _execAndDecode3(ISO_DATE_PATTERN, raw);
  if (iso !== undefined) {
    const [y, mo, d] = iso.groups;
    return {
      iso: joinIsoDate(
        Number.parseInt(y, 10),
        Number.parseInt(mo, 10),
        Number.parseInt(d, 10),
      ),
      start: iso.index,
      end: iso.index + iso.matched.length,
    };
  }
  const us = _execAndDecode3(US_DATE_PATTERN, raw);
  if (us !== undefined) {
    const [mo, d, y] = us.groups;
    return {
      iso: joinIsoDate(
        fullYear(y),
        Number.parseInt(mo, 10),
        Number.parseInt(d, 10),
      ),
      start: us.index,
      end: us.index + us.matched.length,
    };
  }
  const verbal = _execAndDecode3(VERBAL_DATE_PATTERN, raw);
  if (verbal !== undefined) {
    const [monthName, dayStr, yearStr] = verbal.groups;
    return {
      iso: joinIsoDate(
        Number.parseInt(yearStr, 10),
        requireMonthNumber(monthName),
        Number.parseInt(dayStr, 10),
      ),
      start: verbal.index,
      end: verbal.index + verbal.matched.length,
    };
  }
  return undefined;
}

