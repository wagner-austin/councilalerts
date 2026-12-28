export function buildOnBaseHeaders(
  userAgent: string,
): Readonly<Record<string, string>> {
  return Object.freeze({
    "user-agent": userAgent,
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US",
  });
}
