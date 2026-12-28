import {
  CategorySlug,
  isMember,
} from "@councilalerts/shared";
import {
  AttachmentExtractDisposition,
  stampAttachmentExtractDisposition,
  withTenantTransaction,
} from "@councilalerts/db";
import {
  requireString,
} from "../../types.js";
import type {
  ParsedItem,
} from "../../parsers/registry.js";
import { itemFailure } from "../item-failures.js";
import type {
  ItemFailure,
} from "../types/index.js";
import type {
  ActionContext,
  ItemsActionFn,
} from "../types/index.js";
import {
  classifyForExtract,
  formatExtractSkipError,
} from "./classify.js";
import {
  _pollJobToTerminal,
} from "./poll.js";
import {
  extractJobPriority,
} from "./priority.js";
import {
  _submitOne,
} from "./submit.js";

async function _recordDisposition(
  pool: ActionContext["pool"],
  tenantId: string,
  url: string,
  disposition: AttachmentExtractDisposition,
): Promise<void> {
  const stamped = await withTenantTransaction(pool, tenantId, (client) =>
    stampAttachmentExtractDisposition(client, { tenantId, url, disposition }),
  );
  if (!stamped.ok) {
    throw new Error(
      `stampAttachmentExtractDisposition(${disposition}) failed for ${url}: ${stamped.error}`,
    );
  }
}

export const extractPdfAction: ItemsActionFn = async (input, ctx) => {
  if (input.items.length === 0) {
    return {
      type: "extract_pdf",
      attempted: 0,
      succeeded: 0,
      jobIds: [],
      succeededItemKeys: [],
      terminallyFailedItemKeys: [],
      pendingItemKeys: [],
      ineligibleItemKeys: [],
      failures: [],
    };
  }
  const tenantId = input.watcher.tenantId;
  const categoryRaw = requireString(
    input.actionConfig["category"],
    "actionConfig.category",
  );
  if (!isMember(categoryRaw, CategorySlug)) {
    throw new Error(
      `actionConfig.category "${categoryRaw}" is not a valid CategorySlug — must be one of the dot-snake slugs (see @councilalerts/shared document-category-slug)`,
    );
  }
  const category: CategorySlug = categoryRaw;
  const priority = extractJobPriority(category, input.priority);

  const dispatched: Array<{ readonly jobId: string; readonly item: ParsedItem }> = [];
  const failures: ItemFailure[] = [];
  const terminallyFailedItemKeys: string[] = [];

  const ineligibleItemKeys: string[] = [];
  for (const item of input.items) {

    const skipReason = classifyForExtract(item);
    if (skipReason !== undefined) {
      failures.push(itemFailure(item, formatExtractSkipError(skipReason), true));
      terminallyFailedItemKeys.push(item.key);
      ineligibleItemKeys.push(item.key);

      await _recordDisposition(
        ctx.pool,
        tenantId,
        item.url,
        skipReason.reason === "non_pdf_attachment_kind"
          ? AttachmentExtractDisposition.IneligibleType
          : AttachmentExtractDisposition.IneligibleUrl,
      );
      continue;
    }
    const settled = await _submitOne(
      item,
      tenantId,
      category,
      input.watcherRunId,
      priority,
      ctx.extractClient,
    );
    if (settled.ok) {
      dispatched.push(Object.freeze({ jobId: settled.jobId, item }));
    } else {
      failures.push(itemFailure(item, settled.error, settled.terminal));
      if (settled.terminal) {
        terminallyFailedItemKeys.push(item.key);
        if (settled.upstreamGone) {

          await _recordDisposition(
            ctx.pool,
            tenantId,
            item.url,
            AttachmentExtractDisposition.WithdrawnAtSource,
          );
        }
      }
    }
  }

  const polled = await Promise.all(
    dispatched.map(async ({ jobId, item }) => ({
      item,
      result: await _pollJobToTerminal(
        jobId,
        tenantId,
        ctx.extractClient,
        ctx.clock,
      ),
    })),
  );

  const succeededItemKeys: string[] = [];
  const pendingItemKeys: string[] = [];
  for (const { item, result } of polled) {
    if (result.ok) {
      succeededItemKeys.push(item.key);
    } else if ("pending" in result) {

      pendingItemKeys.push(item.key);
    } else {
      failures.push(itemFailure(item, result.error, result.terminal));
      if (result.terminal) {
        terminallyFailedItemKeys.push(item.key);
        if (result.upstreamGone) {

          await _recordDisposition(
            ctx.pool,
            tenantId,
            item.url,
            AttachmentExtractDisposition.WithdrawnAtSource,
          );
        }
      }
    }
  }

  return {
    type: "extract_pdf",
    attempted: input.items.length,
    succeeded: succeededItemKeys.length,
    jobIds: Object.freeze(dispatched.map((d) => d.jobId)),
    succeededItemKeys: Object.freeze([...succeededItemKeys]),
    terminallyFailedItemKeys: Object.freeze([...terminallyFailedItemKeys]),
    pendingItemKeys: Object.freeze([...pendingItemKeys]),
    ineligibleItemKeys: Object.freeze([...ineligibleItemKeys]),
    failures: Object.freeze([...failures]),
  };
};
