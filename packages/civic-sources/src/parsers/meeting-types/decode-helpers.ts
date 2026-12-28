import { requireRecord } from "@councilalerts/shared";

export function decodeRecordArray<T>(
  record: Readonly<Record<string, unknown>>,
  key: string,
  field: string,
  decode: (raw: Readonly<Record<string, unknown>>, elementField: string) => T,
): readonly T[] {
  const value: unknown = record[key];
  if (!Array.isArray(value)) {
    throw new Error(`${field} must be an array, got ${typeof value}`);
  }
  const out: T[] = [];
  for (let i = 0; i < value.length; i++) {
    const elementField = `${field}[${String(i)}]`;
    const raw = requireRecord(value[i], elementField);
    out.push(decode(raw, elementField));
  }
  return out;
}
