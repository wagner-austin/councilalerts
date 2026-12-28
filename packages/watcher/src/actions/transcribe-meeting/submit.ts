import { OPEN_DOWNLOAD_ACCESS, recordingSitting } from "@councilalerts/civic-sources";
import { UpstreamMediaUnavailableError } from "../../clients/media-unavailable.js";
import {
  PlatformKeyType,
  formatErrorChain,
  isMeetingProvenanceConflict,
  isUpstreamContentTerminal,
} from "@councilalerts/shared";
import type {
  AudioMediaResolution,
  PlatformMediaResolver,
} from "../../clients/platform-media-resolver.js";
import type { TranscriberClient } from "@councilalerts/civic-sources";
import type { HttpClient, PlatformKey } from "@councilalerts/shared";
import type {
  DbPool,
} from "@councilalerts/db";
import type {
  ParsedItem,
} from "../../parsers/registry.js";
import { checkOtherSources } from "./other-sources.js";
import type {
  ItemFailed,
} from "../types/index.js";
import type {
  AudioJobSubmitted,
} from "./types.js";

export async function _submitOne(
  item: ParsedItem,
  tenantId: string,
  jurisdiction: string,
  bodySlug: string,
  watcherRunId: number,
  priority: number,
  client: TranscriberClient,
  pool: DbPool,
  eventId: string,
  meetingDate: string,
  primaryKeyType: PlatformKeyType,
  resolver: PlatformMediaResolver | null,
  httpClient: HttpClient,
): Promise<AudioJobSubmitted | ItemFailed> {
  const platformKeys: PlatformKey[] = [{ keyType: primaryKeyType, keyValue: item.key }];
  if (eventId.length > 0) {
    platformKeys.push({ keyType: PlatformKeyType.GranicusEventId, keyValue: eventId });
  }

  const videoPassword =
    typeof item.metadata["videoPassword"] === "string"
      ? item.metadata["videoPassword"]
      : "";

  const failed = (reason: unknown): ItemFailed => ({
    ok: false,

    terminal: isUpstreamContentTerminal(reason) || isMeetingProvenanceConflict(reason),
    error: formatErrorChain(reason),
  });
  const recordUnavailable = async (
    proof: UpstreamMediaUnavailableError,
  ): Promise<AudioMediaResolution | AudioJobSubmitted | ItemFailed> => {
    const found = await checkOtherSources({ pool, httpClient, tenantId, jurisdiction, bodySlug, platformKeys, proof });
    if (found.kind === "recorded-elsewhere") {
      return found.resolution;
    }
    if (found.kind === "unrecorded") {
      return { ok: false, terminal: false, error: found.error };
    }
    const job = await client.submitUnavailable({
      tenantId,
      jurisdiction,
      bodySlug,
      platformKeys,
      audioUrl: item.url,
      title: item.title,
      date: meetingDate,
      meetingType: recordingSitting(item.title),
      watcherRunId,
      reason: proof.reason,
      message: proof.message,
      sourcesChecked: found.checked,
    });
    return { ok: true, jobId: job.jobId, source: item.url };
  };
  return await (
    resolver === null
      ? Promise.resolve<AudioMediaResolution>({
        kind: "audio",
        url: item.url,
        access: OPEN_DOWNLOAD_ACCESS,
      })
      : resolver.resolveMediaUrl(item.url)
  )
    .then<AudioMediaResolution, AudioMediaResolution | AudioJobSubmitted | ItemFailed>(
      (resolved) => resolved,
      (reason: unknown) =>
        reason instanceof UpstreamMediaUnavailableError ? recordUnavailable(reason) : failed(reason),
    )
    .then<AudioJobSubmitted | ItemFailed>((resolved) => {
      if ("ok" in resolved) {
        return resolved;
      }
      return client.submitJob({
        tenantId,
        jurisdiction,
        bodySlug,
        platformKeys,
        audioUrl: resolved.url,
        title: item.title,
        date: meetingDate,
        meetingType: recordingSitting(item.title),
        watcherRunId,
        priority,
        videoPassword,
        access: resolved.access,
      }).then(
        (response): AudioJobSubmitted => ({
          ok: true,
          jobId: response.jobId,
          source: resolved.url,
        }),
      );
    })
    .then<AudioJobSubmitted | ItemFailed, ItemFailed>(
      (outcome) => outcome,

      failed,
    );
}
