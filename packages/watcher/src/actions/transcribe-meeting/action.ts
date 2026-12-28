import { NO_ITEMS_HANDLED, itemFailure } from "../item-failures.js";
import type {
  ItemFailure,
} from "../types/index.js";
import type {
  ItemsActionFn,
} from "../types/index.js";
import {
  dispatchTranscribeItems,
} from "./dispatch.js";
import {
  _pollJobToTerminal,
} from "./poll.js";
import {
  TranscribeSubmitter,
} from "./priority.js";

export const transcribeMeetingAction: ItemsActionFn = async (input, ctx) => {
  if (input.items.length === 0) {
    return {
      type: "transcribe_meeting",
      ...NO_ITEMS_HANDLED,
      failures: [],
    };
  }
  const tenantId = input.watcher.tenantId;
  const dispatch = await dispatchTranscribeItems(input, ctx, TranscribeSubmitter.Poll);
  const failures: ItemFailure[] = [...dispatch.failures];
  const terminallyFailedItemKeys: string[] = [...dispatch.terminallyFailedItemKeys];

  const polled = await Promise.all(
    dispatch.dispatched.map(async ({ jobId, source, item }) => ({
      item,
      result: await _pollJobToTerminal(
        jobId,
        source,
        tenantId,
        ctx.transcribeClient,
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
      }
    }
  }

  return {
    type: "transcribe_meeting",
    attempted: input.items.length,
    succeeded: succeededItemKeys.length,
    jobIds: Object.freeze(dispatch.dispatched.map((d) => d.jobId)),
    succeededItemKeys: Object.freeze([...succeededItemKeys]),
    terminallyFailedItemKeys: Object.freeze([...terminallyFailedItemKeys]),
    pendingItemKeys: Object.freeze([...pendingItemKeys]),
    failures: Object.freeze([...failures]),
  };
};
