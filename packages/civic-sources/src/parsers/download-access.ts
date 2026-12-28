export interface DownloadAccessOpen {
  readonly kind: "open";
}

export interface DownloadAccessHeaders {
  readonly kind: "headers";
  readonly headers: Readonly<Record<string, string>>;
}

export const OPEN_DOWNLOAD_ACCESS: DownloadAccessOpen = Object.freeze({
  kind: "open",
});

export function makeHeadersDownloadAccess(
  headers: Readonly<Record<string, unknown>>,
): DownloadAccessHeaders {
  const copy: Record<string, string> = {};
  for (const name of Object.keys(headers)) {
    const value = headers[name];
    if (typeof value !== "string") {
      throw new Error(
        `makeHeadersDownloadAccess: header ${JSON.stringify(name)} value must be a string, ` +
          `got ${typeof value}`,
      );
    }
    copy[name] = value;
  }
  return Object.freeze({
    kind: "headers",
    headers: Object.freeze(copy),
  });
}

export interface EncodedDownloadAccessOpen {
  readonly kind: "open";
}

export interface EncodedDownloadAccessHeaders {
  readonly kind: "headers";
  readonly headers: Readonly<Record<string, string>>;
}

export function encodeDownloadAccess(
  access: DownloadAccessOpen | DownloadAccessHeaders,
): EncodedDownloadAccessOpen | EncodedDownloadAccessHeaders {
  if (access.kind === "open") {
    return { kind: "open" };
  }
  return { kind: "headers", headers: access.headers };
}
