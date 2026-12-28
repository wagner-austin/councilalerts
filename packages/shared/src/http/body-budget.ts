export const BODY_BYTES_PER_SECOND_FLOOR = 262_144;

export function bodyReadBudgetMs(baseMs: number, contentLength: string | null, bytesPerSecondFloor: number): number {
  const declared = contentLength === null || !/^\d+$/.test(contentLength.trim()) ? 0 : Number(contentLength.trim());
  return baseMs + Math.ceil((declared * 1000) / bytesPerSecondFloor);
}
