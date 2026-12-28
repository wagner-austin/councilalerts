import type { ExtractClient } from "@councilalerts/civic-sources";
import {
  formatErrorChain,
  isUpstreamContentTerminal,
  isUpstreamDocumentGone,
} from "@councilalerts/shared";
import type {
  CategorySlug,
} from "@councilalerts/shared";
import {
  composeSubmitTitle,
} from "../submit-title.js";
import type {
  ParsedItem,
} from "../../parsers/registry.js";
import type {
  JobSubmitted,
} from "../types/index.js";
import type {
  TerminalSubmitFailure,
  TransientSubmitFailure,
} from "./types.js";

export async function _submitOne(
  item: ParsedItem,
  tenantId: string,
  category: CategorySlug,
  watcherRunId: number,
  priority: number,
  client: ExtractClient,
): Promise<JobSubmitted | TransientSubmitFailure | TerminalSubmitFailure> {

  const downloadHeaders =
    item.downloadAccess.kind === "headers"
      ? item.downloadAccess.headers
      : undefined;
  return await client
    .submitJobFromUrl({

      title: composeSubmitTitle(item, category),
      downloadUrl: item.url,
      category,
      tenantId,
      source: "",
      metadata: item.metadata,
      watcherRunId,
      priority,
      ...(downloadHeaders !== undefined ? { downloadHeaders } : {}),

      ...(item.dedupKey !== undefined ? { dedupKey: item.dedupKey } : {}),

      ...(item.pages !== undefined ? { pages: item.pages } : {}),
    })
    .then(
      (response): JobSubmitted => ({
        ok: true,
        jobId: response.jobId,
      }),
      (reason: unknown): TransientSubmitFailure | TerminalSubmitFailure => {
        const error = formatErrorChain(reason);
        if (!isUpstreamContentTerminal(reason)) {
          return { ok: false, terminal: false, error };
        }

        return {
          ok: false,
          terminal: true,
          upstreamGone: isUpstreamDocumentGone(reason),
          error,
        };
      },
    );
}
