import {
  tryBigIntCount,
  tryBoolean,
  tryNumber,
  tryString,
} from "./decode-result.js";
import {
  describeType,
} from "./predicates.js";

export function requireString(value: unknown, field: string): string {
  const r = tryString(value, field);
  if (!r.ok) {
    throw new Error(r.error);
  }
  return r.value;
}

export function requireNumber(value: unknown, field: string): number {
  const r = tryNumber(value, field);
  if (!r.ok) {
    throw new Error(r.error);
  }
  return r.value;
}

export function requireBigIntCount(value: unknown, field: string): number {
  const r = tryBigIntCount(value, field);
  if (!r.ok) {
    throw new Error(r.error);
  }
  return r.value;
}

export function requireBoolean(value: unknown, field: string): boolean {
  const r = tryBoolean(value, field);
  if (!r.ok) {
    throw new Error(r.error);
  }
  return r.value;
}

export function requireUuid(value: unknown, field: string): string {
  const s = requireString(value, field);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      s,
    )
  ) {
    throw new Error(`${field} must be a UUID, got "${s}"`);
  }
  return s;
}

export function requireStringArray(
  value: unknown,
  field: string,
): readonly string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${field} must be an array, got ${describeType(value)}`);
  }
  const result: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const element: unknown = value[i];
    if (typeof element !== "string") {
      throw new Error(`${field}[${String(i)}] must be a string`);
    }
    result.push(element);
  }
  return result;
}

export function requireArrayOf<T>(
  value: unknown,
  field: string,
  decodeItem: (item: unknown, itemField: string) => T,
): readonly T[] {
  if (!Array.isArray(value)) {
    throw new Error(`${field} must be an array, got ${describeType(value)}`);
  }
  return Object.freeze(
    value.map((item: unknown, i: number): T => decodeItem(item, `${field}[${String(i)}]`)),
  );
}

export function requireDate(value: unknown, field: string): Date {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === "string") {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) {
      throw new Error(`${field} is not a valid date: "${value}"`);
    }
    return d;
  }
  throw new Error(
    `${field} must be a Date or date string, got ${describeType(value)}`,
  );
}

export function requireMatchGroup(
  match: RegExpExecArray,
  index: number,
): string {
  const group = match[index];
  if (group === undefined) {
    throw new Error(`regex match group ${String(index)} missing`);
  }
  return group;
}

export function requireExecMatch(
  match: RegExpExecArray | null,
  what: string,
): RegExpExecArray {
  if (match === null) {
    throw new Error(`${what}: pattern matched nothing`);
  }
  return match;
}

export function requireIndex<T>(
  items: readonly T[],
  index: number,
  what: string,
): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(
      `${what}: no element at index ${String(index)} (length ${String(items.length)})`,
    );
  }
  return item;
}
