export function normaliseNumber(number: string): string {
  return number
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/\b0+(?=\d)/g, "");
}
