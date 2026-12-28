import { requireNumber } from "./require.js";

export function requirePositiveInteger(value: unknown, field: string): number {
  const number = requireNumber(value, field);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error(`${field} must be a positive whole number, got ${JSON.stringify(value)}`);
  }
  return number;
}

export function requireThresholdPercent(value: unknown, field: string): number {
  const percent = requirePositiveInteger(value, field);
  if (percent >= 100) {
    throw new Error(`${field} must be below 100, which no rate can exceed, got ${String(percent)}`);
  }
  return percent;
}
