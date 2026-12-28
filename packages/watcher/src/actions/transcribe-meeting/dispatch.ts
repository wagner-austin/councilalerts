import {
  buildGranicusHost,
  decodeOptionalGranicusViewRef,
  requireTranscriptionKeyType,
} from "@councilalerts/civic-sources";
import { formatErrorChain } from "@councilalerts/shared";
import { createRealGranicusClient } from "../../clients/granicus/client.js";
import type {
  ParsedItem,
} from "../../parsers/registry.js";
import { requireActionBody } from "../action-body.js";
import { itemFailure } from "../item-failures.js";
import type {
  ActionContext,
  ItemFailure,
  ItemsActionInput,
} from "../types/index.js";
import {
  _readIsoMeetingDate,
} from "./source-mapping.js";
import {
  type TranscribeSubmitter,
  transcribeJobPriority,
} from "./priority.js";
import { resolverForUrl } from "./resolver-for-url.js";
import {
  _submitOne,
} from "./submit.js";
import {
  NON_TRANSCRIBABLE_TITLE_PATTERN,
  isNonTranscribableTitle,
} from "./types.js";

export interface TranscribeDispatch {

  readonly dispatched: readonly {
    readonly jobId: string;
    readonly source: string;
    readonly item: ParsedItem;
  }[];

  readonly failures: readonly ItemFailure[];

  readonly terminallyFailedItemKeys: readonly string[];
}

export async function dispatchTranscribeItems(
  input: ItemsActionInput,
  ctx: ActionContext,
  submitter: TranscribeSubmitter,
): Promise<TranscribeDispatch> {
  const queuePriority = transcribeJobPriority(submitter, input.priority);
  const tenantId = input.watcher.tenantId;
  const { jurisdiction, bodySlug } = requireActionBody(input.actionConfig);

  const granicusView = decodeOptionalGranicusViewRef(input.watcher.sourceConfig);

  const primaryKeyType = requireTranscriptionKeyType(input.watcher);

  const dispatched: Array<TranscribeDispatch["dispatched"][number]> = [];
  const failures: ItemFailure[] = [];
  const terminallyFailedItemKeys: string[] = [];
  for (const item of input.items) {
    if (item.key.length === 0) {

      failures.push(
        itemFailure(
          item,
          `transcribe_meeting: item title=${JSON.stringify(item.title)} has ` +
            `empty key (no Granicus clip_id). Likely cause: this watcher is ` +
            `wired with a non-video parser; transcribe_meeting only applies ` +
            `to video-bearing Granicus RSS items.`,
          true,
        ),
      );

      continue;
    }

    if (isNonTranscribableTitle(item.title)) {

      failures.push(
        itemFailure(
          item,
          `transcribe_meeting: skipping non-transcribable item — title ` +
            `${JSON.stringify(item.title)} indicates a cancelled / continued / ` +
            `postponed upstream record or a notice posting (matches ` +
            `${String(NON_TRANSCRIBABLE_TITLE_PATTERN)} or @councilalerts/shared's ` +
            `isNoticePosting). No video exists to ` +
            `download; bypassing transcriber-api dispatch.`,
          true,
        ),
      );
      terminallyFailedItemKeys.push(item.key);
      continue;
    }

    const eventIdPromise: Promise<
      | { readonly ok: true; readonly eventId: string }
      | { readonly ok: false; readonly failure: ItemFailure }
    > =
      granicusView !== null
        ? createRealGranicusClient(
          buildGranicusHost(granicusView.granicusSubdomain),
          jurisdiction,
          granicusView.granicusSubdomain,
          granicusView.viewId,
          ctx.httpClient,
        )
          .resolveEventIdFromClip(item.key)
          .then(
            (id) => ({ ok: true as const, eventId: id }),
            (reason: unknown) => ({
              ok: false as const,
              failure: itemFailure(
                item,
                `transcribe_meeting: resolveEventIdFromClip failed for ` +
                  `clip_id=${item.key}: ${formatErrorChain(reason)}`,
                false,
              ),
            }),
          )
        : Promise.resolve({ ok: true as const, eventId: "" });
    const eventIdOutcome = await eventIdPromise;
    if (!eventIdOutcome.ok) {
      failures.push(eventIdOutcome.failure);
      continue;
    }
    const eventId = eventIdOutcome.eventId;

    const resolver = resolverForUrl(item.url, ctx.httpClient);

    const settled = await _submitOne(
      item,
      tenantId,
      jurisdiction,
      bodySlug,
      input.watcherRunId,
      queuePriority,
      ctx.transcribeClient,
      ctx.pool,
      eventId,
      _readIsoMeetingDate(item),
      primaryKeyType,
      resolver,
      ctx.httpClient,
    );
    if (settled.ok) {
      dispatched.push(Object.freeze({ jobId: settled.jobId, source: settled.source, item }));
    } else {
      failures.push(itemFailure(item, settled.error, settled.terminal));
      if (settled.terminal) {
        terminallyFailedItemKeys.push(item.key);
      }
    }
  }
  return Object.freeze({
    dispatched: Object.freeze([...dispatched]),
    failures: Object.freeze([...failures]),
    terminallyFailedItemKeys: Object.freeze([...terminallyFailedItemKeys]),
  });
}
