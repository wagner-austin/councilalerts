const OWN_LINE_OPENING: RegExp =
  /^(?:\[\d{1,2}:\d{2}(?::\d{2})?\]|[A-Z][A-Za-z ]{0,30}:\s|[•▪◦*–-]\s|\d{1,2}[.)]\s)/u;

function isHeading(line: string): boolean {
  return /\p{Lu}/u.test(line) && !/\p{Ll}/u.test(line);
}

function joinWrappedLines(paragraph: string): string {

  const lines = paragraph.split("\n").map((line) => line.trim().replace(/[ \t]+/gu, " "));
  let joined = "";
  let previous = "";
  for (const line of lines) {
    if (joined.length === 0) {
      joined = line;
    } else if (OWN_LINE_OPENING.test(line) || isHeading(line) || isHeading(previous)) {
      joined = `${joined}\n${line}`;
    } else if (/\p{Ll}-$/u.test(joined) && /^\p{Ll}/u.test(line)) {
      joined = `${joined.slice(0, -1)}${line}`;
    } else {
      joined = `${joined} ${line}`;
    }
    previous = line;
  }
  return joined;
}

export function reflowSnippet(snippet: string): string {
  return snippet
    .replace(/\r\n?/gu, "\n")
    .split(/\n[ \t]*\n\s*/u)
    .map(joinWrappedLines)
    .filter((paragraph) => paragraph.length > 0)
    .join("\n\n");
}
