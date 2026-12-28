import { describe, expect, it } from "vitest";
import {
  INTERNAL_API_MAX_IN_FLIGHT_KEY,
  decodeInternalApiMaxInFlight,
} from "../src/internal-api.js";

function envFromMap(map: Readonly<Record<string, string>>): (key: string) => string | undefined {
  return (key: string): string | undefined => map[key];
}

describe("decodeInternalApiMaxInFlight", () => {
  it("names the variable", () => {
    expect(INTERNAL_API_MAX_IN_FLIGHT_KEY).toBe("WATCHER_INTERNAL_API_MAX_IN_FLIGHT");
  });

  it("decodes a positive whole number", () => {
    expect(decodeInternalApiMaxInFlight(envFromMap({ WATCHER_INTERNAL_API_MAX_IN_FLIGHT: "16" }))).toBe(16);
    expect(decodeInternalApiMaxInFlight(envFromMap({ WATCHER_INTERNAL_API_MAX_IN_FLIGHT: "1" }))).toBe(1);
  });

  it("refuses an unset variable, saying what it bounds", () => {
    expect(() => decodeInternalApiMaxInFlight(envFromMap({}))).toThrow(
      "WATCHER_INTERNAL_API_MAX_IN_FLIGHT_MISSING: WATCHER_INTERNAL_API_MAX_IN_FLIGHT must be set to the most " +
        "requests the watcher holds open against doc-extract-api and transcriber-api at once",
    );
  });

  it("refuses zero, a negative, a fraction, an exponent, a word and an empty string, naming the value", () => {
    for (const raw of ["0", "-3", "2.5", "1e2", "sixteen", "", " 16", "016"]) {
      expect(() => decodeInternalApiMaxInFlight(envFromMap({ WATCHER_INTERNAL_API_MAX_IN_FLIGHT: raw }))).toThrow(
        `WATCHER_INTERNAL_API_MAX_IN_FLIGHT_INVALID: WATCHER_INTERNAL_API_MAX_IN_FLIGHT must be a positive whole number, got "${raw}"`,
      );
    }
  });
});
