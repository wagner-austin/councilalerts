const FIELD_MARKER = /^\.\.[a-z]+$/i;

const TITLE_MARKER = "..title";

const LABEL_LINE = /^[A-Za-z][A-Za-z /&-]{0,40}:$/;

export function matterTextHoldsMoreThanTitle(plain: string): boolean {
  let inTitle = false;
  for (const raw of plain.split(/\r?\n/)) {
    const line = raw.trim();
    if (FIELD_MARKER.test(line)) {
      inTitle = line.toLowerCase() === TITLE_MARKER;
    } else if (!inTitle && line !== "" && !LABEL_LINE.test(line)) {
      return true;
    }
  }
  return false;
}
