import type { LegistarMatter } from "./types.js";

export const LEGISTAR_INSITE_AGENDA_LINK_REGEX: RegExp =
  /View\.ashx\?M=A&(?:amp;)?ID=(\d+)&(?:amp;)?GUID=([0-9A-Fa-f-]+)/;

export const LEGISTAR_INSITE_MINUTES_LINK_REGEX: RegExp =
  /View\.ashx\?M=M&(?:amp;)?ID=(\d+)&(?:amp;)?GUID=([0-9A-Fa-f-]+)/;

export function extractInSiteAgendaPdfUrl(
  html: string,
  inSiteUrl: string,
): string | null {
  return _extractInSiteViewUrl(LEGISTAR_INSITE_AGENDA_LINK_REGEX, "A", html, inSiteUrl);
}

export function extractInSiteMinutesPdfUrl(
  html: string,
  inSiteUrl: string,
): string | null {
  return _extractInSiteViewUrl(LEGISTAR_INSITE_MINUTES_LINK_REGEX, "M", html, inSiteUrl);
}

function _extractInSiteViewUrl(
  linkRegex: RegExp,
  view: "A" | "M",
  html: string,
  inSiteUrl: string,
): string | null {
  const groups = _firstTwoCaptureGroups(linkRegex, html);
  if (groups === undefined) return null;
  const origin = new URL(inSiteUrl).origin;
  return `${origin}/View.ashx?M=${view}&ID=${groups[0]}&GUID=${groups[1]}`;
}

export function _firstTwoCaptureGroups(
  re: RegExp,
  input: string,
): readonly [string, string] | undefined {
  const match = re.exec(input);
  if (match === null) return undefined;
  const a = match[1];
  const b = match[2];
  if (a === undefined || b === undefined) return undefined;
  return [a, b];
}

export function filterMinutesMatters(
  matters: readonly LegistarMatter[],
  titlePattern: RegExp,
): readonly (LegistarMatter & { readonly title: string })[] {
  return Object.freeze(
    matters.filter(
      (m): m is LegistarMatter & { readonly title: string } =>
        m.title !== null && titlePattern.test(m.title),
    ),
  );
}
