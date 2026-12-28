import { MinutesHost, MinutesOwner } from "../types/minutes-host.js";

export interface LaserficheMinutesHostArgs {

  readonly baseUrl: string;

  readonly repo: string;

  readonly documentFolderIds: readonly number[];

  readonly owner?: MinutesOwner.Host;
}

export function minutesHostSourceConfig(
  host: LaserficheMinutesHostArgs | undefined,
): Readonly<Record<string, unknown>> {
  return host === undefined
    ? {}
    : {
      minutesHost: MinutesHost.LaserfichePortal,
      laserficheBaseUrl: host.baseUrl,
      laserficheRepo: host.repo,
      laserficheDocumentFolderIds: [...host.documentFolderIds],
      ...(host.owner === undefined ? {} : { minutesOwner: host.owner }),
    };
}
