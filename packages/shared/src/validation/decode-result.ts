import {
  formatErrorChain,
} from "../error-format.js";
import {
  describeType,
  isRecord,
} from "./predicates.js";

export interface DecodeOk<T> {
  readonly ok: true;
  readonly value: T;
}

export interface DecodeErr {
  readonly ok: false;
  readonly error: string;
  readonly cause?: unknown;
}

export function decodeOk<T>(value: T): DecodeOk<T> {
  return { ok: true, value };
}

export function decodeErr(error: string): DecodeErr {
  return { ok: false, error };
}

export function tryRecord(
  value: unknown,
  context: string,
): DecodeOk<Readonly<Record<string, unknown>>> | DecodeErr {
  if (!isRecord(value)) {
    return decodeErr(`${context} must be a JSON object`);
  }
  return decodeOk(value);
}

export function tryString(
  value: unknown,
  field: string,
): DecodeOk<string> | DecodeErr {
  if (typeof value !== "string") {
    return decodeErr(`${field} must be a string, got ${describeType(value)}`);
  }
  return decodeOk(value);
}

export function tryNumber(
  value: unknown,
  field: string,
): DecodeOk<number> | DecodeErr {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return decodeErr(`${field} must be a number, got ${describeType(value)}`);
  }
  return decodeOk(value);
}

export function tryBigIntCount(
  value: unknown,
  field: string,
): DecodeOk<number> | DecodeErr {
  if (typeof value === "number") {
    if (Number.isSafeInteger(value) && value >= 0) {
      return decodeOk(value);
    }
    return decodeErr(
      `${field} must be a non-negative safe integer, got number ${String(value)}`,
    );
  }
  if (typeof value === "string") {
    if (!/^(0|[1-9][0-9]*)$/.test(value)) {
      return decodeErr(
        `${field} must be a non-negative integer string of digits, got "${value}"`,
      );
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
      return decodeErr(
        `${field} exceeds Number.MAX_SAFE_INTEGER, got "${value}"`,
      );
    }
    return decodeOk(parsed);
  }
  return decodeErr(
    `${field} must be a string or number, got ${describeType(value)}`,
  );
}

export function tryBoolean(
  value: unknown,
  field: string,
): DecodeOk<boolean> | DecodeErr {
  if (typeof value !== "boolean") {
    return decodeErr(`${field} must be a boolean, got ${describeType(value)}`);
  }
  return decodeOk(value);
}

export function tryCompileRegex(
  pattern: string,
  field: string,
): DecodeOk<RegExp> | DecodeErr {
  try {
    return decodeOk(new RegExp(pattern));
  } catch (err: unknown) {

    return decodeErr(`${field} is not a valid regex: ${String(err)}`);
  }
}

export function tryParseJson(
  source: string,
  field: string,
): DecodeOk<unknown> | DecodeErr {
  try {
    return decodeOk(JSON.parse(source));
  } catch (err: unknown) {

    return decodeErr(`${field} is not valid JSON: ${String(err)}`);
  }
}

export function trySync<T>(fn: () => T): DecodeOk<T> | DecodeErr {
  try {
    return decodeOk(fn());
  } catch (err: unknown) {
    return caughtErr(err);
  }
}

function caughtErr(err: unknown): DecodeErr {
  const failure = decodeErr(formatErrorChain(err));
  Object.defineProperty(failure, "cause", { value: err, enumerable: false });
  return failure;
}

export async function tryAsync<T>(
  fn: () => Promise<T>,
): Promise<DecodeOk<T> | DecodeErr> {
  try {
    return decodeOk(await fn());
  } catch (err: unknown) {
    return caughtErr(err);
  }
}
