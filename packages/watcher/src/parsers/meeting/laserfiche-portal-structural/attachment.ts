import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
  ParsedAttachment,
} from "@councilalerts/civic-sources";
import type { ListedPlatformFile, PlatformPolicy, RawPlatformFile } from "../platform-adapter.js";

export function documentRawFile(
  url: string,
  title: string,
  access: DownloadAccessOpen | DownloadAccessHeaders,
): RawPlatformFile {
  return {
    url,
    classificationUrl: new URL(url).pathname,
    title,
    pages: null,
    downloadAccess: access,
  };
}

export function rawListedDocument(
  url: string,
  title: string,
  access: DownloadAccessOpen | DownloadAccessHeaders,
): ListedPlatformFile {
  return { kind: "raw", file: documentRawFile(url, title, access) };
}

export function documentAttachment(
  url: string,
  title: string,
  access: DownloadAccessOpen | DownloadAccessHeaders,
  policy: PlatformPolicy,
): ParsedAttachment {
  return policy.attachment(documentRawFile(url, title, access));
}
