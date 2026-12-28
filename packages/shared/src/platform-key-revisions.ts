import { PLATFORM_CATALOG } from "./platform-descriptors.js";
import type { PlatformKey, PlatformKeyType } from "./platform-keys.js";

export const PLATFORM_KEY_PARSE_REVISIONS: Readonly<Record<PlatformKeyType, number>> =
  PLATFORM_CATALOG.parseRevisions;

export function meetingParseRevision(platformKeys: readonly PlatformKey[]): number {
  return platformKeys.reduce((high, key) => Math.max(high, PLATFORM_KEY_PARSE_REVISIONS[key.keyType]), 0);
}
