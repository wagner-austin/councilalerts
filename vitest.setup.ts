const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const originalFetch = globalThis.fetch;

globalThis.fetch = function guardedFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const rawUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return originalFetch(input, init);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    return Promise.reject(
      new Error(`OFF_LOOPBACK_REQUEST: make check refuses ${rawUrl}`),
    );
  }
  return originalFetch(input, init);
};
