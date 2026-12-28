import { OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import { playsSameRecording } from "../../clients/granicus/media-player-parse.js";
import { UpstreamMediaUnavailableError } from "../../clients/media-unavailable.js";
import type { AudioMediaResolution } from "../../clients/platform-media-resolver.js";
import { selectSourceListings, SourceListingState, withTenantTransaction } from "@councilalerts/db";
import type { DbPool } from "@councilalerts/db";
import { formatErrorChain } from "@councilalerts/shared";
import type { HttpClient, PlatformKey } from "@councilalerts/shared";

import { resolverForUrl } from "./resolver-for-url.js";

export interface SourcesCovered {
  readonly kind: "covered";

  readonly checked: string;
}

export interface SourcesRecordedElsewhere {
  readonly kind: "recorded-elsewhere";
  readonly resolution: AudioMediaResolution;
}

export interface SourcesUnrecorded {
  readonly kind: "unrecorded";

  readonly error: string;
}

export interface CheckOtherSourcesParams {
  readonly pool: DbPool;
  readonly httpClient: HttpClient;
  readonly tenantId: string;
  readonly jurisdiction: string;
  readonly bodySlug: string;

  readonly platformKeys: readonly PlatformKey[];

  readonly proof: UpstreamMediaUnavailableError;
}

async function resolveListed(url: string, httpClient: HttpClient): Promise<AudioMediaResolution> {
  const resolver = resolverForUrl(url, httpClient);
  return resolver === null ? { kind: "audio", url, access: OPEN_DOWNLOAD_ACCESS } : await resolver.resolveMediaUrl(url);
}

export async function checkOtherSources(
  params: CheckOtherSourcesParams,
): Promise<SourcesCovered | SourcesRecordedElsewhere | SourcesUnrecorded> {
  const read = await withTenantTransaction(params.pool, params.tenantId, (client) =>
    selectSourceListings(client, {
      tenantId: params.tenantId,
      jurisdiction: params.jurisdiction,
      bodySlug: params.bodySlug,
      itemMembers: params.platformKeys.map((key) => `${key.keyType}:${key.keyValue}`),
    }),
  );
  if (!read.ok) {
    throw new Error(`transcribe_meeting: reading the body's source listings failed: ${read.error}`);
  }
  const checked: string[] = [];
  const unrecorded: string[] = [];
  for (const listing of read.value) {
    if (listing.state === SourceListingState.NotCounted) {
      unrecorded.push(`${listing.watcherName} (${listing.sourceType}) has no counted listing`);
      continue;
    }
    if (listing.state === SourceListingState.RecordingsUnrecorded) {
      unrecorded.push(`${listing.watcherName} (${listing.sourceType}) counted members without their recordings`);
      continue;
    }
    if (listing.listedRecordings.length === 0) {
      checked.push(`${listing.watcherName} none`);
      continue;
    }
    for (const { member, recording } of listing.listedRecordings) {
      if (playsSameRecording(recording, params.proof.url)) {
        checked.push(`${listing.watcherName} ${member} same recording`);
        continue;
      }
      const resolved = await resolveListed(recording, params.httpClient).then(
        (resolution): AudioMediaResolution | UpstreamMediaUnavailableError => resolution,
        (reason: unknown): AudioMediaResolution | UpstreamMediaUnavailableError => {
          if (reason instanceof UpstreamMediaUnavailableError) {
            return reason;
          }
          throw new Error(
            `transcribe_meeting: resolving ${listing.watcherName}'s recording ${recording} of ${member} failed: ` +
              formatErrorChain(reason),
          );
        },
      );
      if (!(resolved instanceof UpstreamMediaUnavailableError)) {
        return { kind: "recorded-elsewhere", resolution: resolved };
      }
      checked.push(`${listing.watcherName} ${member} ${recording} unavailable ${resolved.reason}`);
    }
  }
  if (unrecorded.length > 0) {
    return {
      kind: "unrecorded",
      error:
        `SOURCE_RECORDINGS_UNRECORDED: ${unrecorded.join("; ")}; ` +
        "the meeting is not recorded unavailable while these sources may hold another recording; " +
        `their next count decides; ${formatErrorChain(params.proof)}`,
    };
  }
  return { kind: "covered", checked: checked.length === 0 ? "none" : checked.join("; ") };
}
