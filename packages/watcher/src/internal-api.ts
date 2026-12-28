export const INTERNAL_API_MAX_IN_FLIGHT_KEY = "WATCHER_INTERNAL_API_MAX_IN_FLIGHT";

const POSITIVE_WHOLE_NUMBER = /^[1-9][0-9]*$/;

export function decodeInternalApiMaxInFlight(
  getEnv: (key: string) => string | undefined,
): number {
  const raw = getEnv(INTERNAL_API_MAX_IN_FLIGHT_KEY);
  if (raw === undefined) {
    throw new Error(
      `WATCHER_INTERNAL_API_MAX_IN_FLIGHT_MISSING: ${INTERNAL_API_MAX_IN_FLIGHT_KEY} must be set ` +
        "to the most requests the watcher holds open against doc-extract-api and transcriber-api at once",
    );
  }
  if (!POSITIVE_WHOLE_NUMBER.test(raw)) {
    throw new Error(
      `WATCHER_INTERNAL_API_MAX_IN_FLIGHT_INVALID: ${INTERNAL_API_MAX_IN_FLIGHT_KEY} must be a positive ` +
        `whole number, got "${raw}"`,
    );
  }
  return Number(raw);
}
