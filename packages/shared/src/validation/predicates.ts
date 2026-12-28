export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function describeType(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  return typeof value;
}

export function requireRecord(
  value: unknown,
  field: string,
): Readonly<Record<string, unknown>> {
  if (!isRecord(value)) {
    throw new Error(`${field} must be an object`);
  }
  return value;
}

export function readString(
  obj: Record<string, unknown>,
  key: string,
): string | null {
  const val: unknown = obj[key];
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  return null;
}

export function readNumber(
  obj: Record<string, unknown>,
  key: string,
): number | null {
  const val: unknown = obj[key];
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const parsed = Number(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

export function readBoolean(
  obj: Record<string, unknown>,
  key: string,
): boolean | null {
  const val: unknown = obj[key];
  if (typeof val === "boolean") return val;
  return null;
}

export function asOptionalString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  return undefined;
}

export function asOptionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && !Number.isNaN(value)) return value;
  return undefined;
}

export function asOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  return undefined;
}
