import { decodeErr, decodeOk, type DecodeErr, type DecodeOk } from "./decode-result.js";
import { describeType } from "./predicates.js";

export function isMember<E extends string>(
  value: unknown,
  members: Readonly<Record<string, E>>,
): value is E {
  return Object.values(members).some((member: E): boolean => member === value);
}

export function requireMember<E extends string>(
  value: unknown,
  field: string,
  members: Readonly<Record<string, E>>,
): E {
  if (isMember(value, members)) {
    return value;
  }
  throw new Error(memberRefusal(value, field, members));
}

export function tryMember<E extends string>(
  value: unknown,
  field: string,
  members: Readonly<Record<string, E>>,
): DecodeOk<E> | DecodeErr {
  if (isMember(value, members)) {
    return decodeOk(value);
  }
  return decodeErr(memberRefusal(value, field, members));
}

function memberRefusal<E extends string>(
  value: unknown,
  field: string,
  members: Readonly<Record<string, E>>,
): string {
  const got = typeof value === "string" ? JSON.stringify(value) : describeType(value);
  const admitted = Object.values(members).map((member: E): string => JSON.stringify(member));
  return `${field} must be one of ${admitted.join(", ")}, got ${got}`;
}
