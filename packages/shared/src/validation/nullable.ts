import {
  requireBoolean,
  requireDate,
  requireNumber,
  requireString,
} from "./require.js";

export function requireNullableDate(
  value: unknown,
  field: string,
): Date | null {
  if (value === null) {
    return null;
  }
  return requireDate(value, field);
}

export function requireNullableString(
  value: unknown,
  field: string,
): string | null {
  if (value === null) {
    return null;
  }
  return requireString(value, field);
}

export function requireNullableNumber(
  value: unknown,
  field: string,
): number | null {
  if (value === null) {
    return null;
  }
  return requireNumber(value, field);
}

export function requireNullableBoolean(
  value: unknown,
  field: string,
): boolean | null {
  if (value === null) {
    return null;
  }
  return requireBoolean(value, field);
}

export function requireOptionalString(
  value: unknown,
  field: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return requireString(value, field);
}

export function requireOptionalNumber(
  value: unknown,
  field: string,
): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  return requireNumber(value, field);
}

export function requireOptionalDate(
  value: unknown,
  field: string,
): Date | null {
  if (value === undefined || value === null) {
    return null;
  }
  return requireDate(value, field);
}
