export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export const TITLE_MAX_LENGTH: number = 500;

export function cappedTitle(text: string): string {
  return text.slice(0, TITLE_MAX_LENGTH);
}
