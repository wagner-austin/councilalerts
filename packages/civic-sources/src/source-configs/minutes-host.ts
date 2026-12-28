import { requireMember } from "@councilalerts/shared";
import { z } from "zod";
import { MinutesHost, MinutesOwner } from "../source-registry/types/minutes-host.js";
import { POSITIVE_INT_ARRAY, parseStrictSourceConfig } from "./_primitives.js";

export interface LaserficheMinutesHost {
  readonly owner: MinutesOwner;
  readonly baseUrl: string;
  readonly repo: string;
  readonly documentFolderIds: readonly number[];
}

export const LASERFICHE_MINUTES_HOST_WIRE_FIELDS = {
  minutesHost: z.string().optional(),
  minutesOwner: z.string().optional(),
  laserficheBaseUrl: z.string().optional(),
  laserficheRepo: z.string().optional(),
  laserficheDocumentFolderIds: POSITIVE_INT_ARRAY.optional(),
} as const;

const MinutesHostFragmentSchema = z.object(LASERFICHE_MINUTES_HOST_WIRE_FIELDS);

export function decodeMinutesHost(
  sourceConfig: Readonly<Record<string, unknown>>,
): LaserficheMinutesHost | null {
  const parsed = parseStrictSourceConfig(MinutesHostFragmentSchema, sourceConfig);
  if (parsed.minutesHost === undefined) return null;
  if (parsed.minutesHost !== MinutesHost.LaserfichePortal) {
    throw new Error(
      `MINUTES_HOST_UNKNOWN: sourceConfig.minutesHost is "${parsed.minutesHost}"; the only host is "${MinutesHost.LaserfichePortal}"`,
    );
  }
  if (parsed.laserficheBaseUrl === undefined) {
    throw new Error("sourceConfig.laserficheBaseUrl: required when minutesHost is declared");
  }
  if (parsed.laserficheRepo === undefined) {
    throw new Error("sourceConfig.laserficheRepo: required when minutesHost is declared");
  }
  if (parsed.laserficheDocumentFolderIds === undefined) {
    throw new Error("sourceConfig.laserficheDocumentFolderIds: required when minutesHost is declared");
  }
  return {
    owner:
      parsed.minutesOwner === undefined
        ? MinutesOwner.Listing
        : requireMember(parsed.minutesOwner, "sourceConfig.minutesOwner", MinutesOwner),
    baseUrl: parsed.laserficheBaseUrl,
    repo: parsed.laserficheRepo,
    documentFolderIds: Object.freeze([...parsed.laserficheDocumentFolderIds]),
  };
}
