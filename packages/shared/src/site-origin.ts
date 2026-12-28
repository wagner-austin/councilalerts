export const SITE_ORIGIN_ENV = "SITE_ORIGIN";

export function parseSiteOrigin(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? "";
  if (trimmed.length === 0) {
    throw new Error(`${SITE_ORIGIN_ENV} is required and must be an http:// or https:// origin (for example https://example.com)`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${SITE_ORIGIN_ENV} must be a valid URL origin, got "${trimmed}"`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${SITE_ORIGIN_ENV} must use http: or https:, got "${parsed.protocol}"`);
  }
  if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "" || trimmed.endsWith("/")) {
    throw new Error(`${SITE_ORIGIN_ENV} must be a bare origin without path, query, fragment, or trailing slash, got "${trimmed}"`);
  }
  return parsed.origin;
}

export function requireSiteOrigin(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  return parseSiteOrigin(env[SITE_ORIGIN_ENV]);
}
