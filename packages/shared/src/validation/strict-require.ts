import { describeType, isRecord } from "./predicates.js";

export class ValidationError extends Error {
  public override readonly name = "ValidationError";
  public readonly path: string;

  public constructor(path: string, message: string, options?: ErrorOptions) {
    super(`${path}: ${message}`, options);
    this.path = path;
  }
}

export function requirePlainObject(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new ValidationError(path, `expected object, got ${describeType(value)}`);
  }
  return value;
}

export function requireNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new ValidationError(path, `expected string, got ${describeType(value)}`);
  }
  if (value.length === 0) {
    throw new ValidationError(path, "expected non-empty string");
  }
  return value;
}

export function requireStringAllowEmpty(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new ValidationError(path, `expected string, got ${describeType(value)}`);
  }
  return value;
}

export function requireFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ValidationError(path, `expected finite number, got ${describeType(value)}`);
  }
  return value;
}

export function requireInt(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (!Number.isInteger(n)) {
    throw new ValidationError(path, `expected integer, got ${String(n)}`);
  }
  return n;
}

export function requireArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(path, `expected array, got ${describeType(value)}`);
  }
  return value;
}

export function requireEnum<T extends string>(
  value: unknown,
  path: string,
  allowed: readonly T[],
): T {
  const s = requireNonEmptyString(value, path);
  for (const a of allowed) {
    if (s === a) {
      return a;
    }
  }
  throw new ValidationError(path, `expected one of ${allowed.join(", ")}, got '${s}'`);
}

export function getString(rec: Record<string, unknown>, key: string, path: string): string {
  return requireNonEmptyString(rec[key], `${path}.${key}`);
}

export function getOptionalString(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): string | undefined {
  if (!(key in rec) || rec[key] === undefined || rec[key] === null) {
    return undefined;
  }
  return requireNonEmptyString(rec[key], `${path}.${key}`);
}

export function getOptionalNumber(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined {
  if (!(key in rec) || rec[key] === undefined || rec[key] === null) {
    return undefined;
  }
  return requireFiniteNumber(rec[key], `${path}.${key}`);
}

export function getOptionalInt(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined {
  if (!(key in rec) || rec[key] === undefined || rec[key] === null) {
    return undefined;
  }
  return requireInt(rec[key], `${path}.${key}`);
}

export function getOptionalStringOrInt(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): number | string | undefined {
  if (!(key in rec) || rec[key] === undefined || rec[key] === null) {
    return undefined;
  }
  const value = rec[key];
  if (typeof value === "string") {
    if (value.length === 0) {
      throw new ValidationError(`${path}.${key}`, "expected non-empty string");
    }
    return value;
  }
  return requireInt(value, `${path}.${key}`);
}

export function getOptionalPlainObject(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): Record<string, unknown> | undefined {
  if (!(key in rec) || rec[key] === undefined || rec[key] === null) {
    return undefined;
  }
  return requirePlainObject(rec[key], `${path}.${key}`);
}
