import { OPEN_DOWNLOAD_ACCESS, pageSpanSuffix } from "@councilalerts/civic-sources";
import { CategorySlug, formatErrorChain, isMember } from "@councilalerts/shared";
import {
  lockPrimaryElectionForBodyBySlug,
  reopenMeetingsWithStrandedAttachments,
  selectStrandedAttachmentsForResubmit,
  withTenantTransaction,
} from "@councilalerts/db";
import type { StrandedAttachmentForResubmit } from "@councilalerts/db";

import { requireString } from "../types.js";
import { requireActionBody } from "./action-body.js";
import { _submitOne, extractJobPriority } from "./extract-pdf/index.js";
import { NO_ITEMS_HANDLED, bodyFailure } from "./item-failures.js";
import type {
  ActionContext,
  ItemFailure,
  ItemsActionFn,
  ItemsActionInput,
  RedriveStrandedAttachmentsActionResult,
} from "./types/index.js";

const _UNLIMITED_MAX_AGE_SENTINEL: string = "unlimited";

const _EMPTY_NUMBERS: readonly number[] = Object.freeze([]);
const _EMPTY_STRINGS: readonly string[] = Object.freeze([]);
const _EMPTY_FAILURES: readonly ItemFailure[] = Object.freeze([]);

function _decodeMaxReopensPerRun(value: unknown): number {
  const raw = requireString(value, "actionConfig.maxReopensPerRun");
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== raw) {
    throw new Error(
      `actionConfig.maxReopensPerRun must be a positive integer string, got ${JSON.stringify(raw)}`,
    );
  }
  return parsed;
}

function _decodeMaxAgeDaysOverride(value: unknown): number | null {
  if (value === undefined) return null;
  const raw = requireString(value, "actionConfig.maxAgeDaysOverride");
  if (raw === _UNLIMITED_MAX_AGE_SENTINEL) return null;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== raw) {
    throw new Error(
      `actionConfig.maxAgeDaysOverride must be ${JSON.stringify(_UNLIMITED_MAX_AGE_SENTINEL)} or a positive integer string, got ${JSON.stringify(raw)}`,
    );
  }
  return parsed;
}

const _RESUBMIT_MIN_MEETING_AGE_DAYS = 30;

const _DEFAULT_MAX_RESUBMITS_PER_RUN = 10;

const _EMPTY_CANDIDATES: readonly StrandedAttachmentForResubmit[] =
  Object.freeze([]);

function _decodeMaxResubmitsPerRun(raw: unknown): number {
  if (raw === undefined) {
    return _DEFAULT_MAX_RESUBMITS_PER_RUN;
  }
  const value = Number(requireString(raw, "actionConfig.maxResubmitsPerRun"));
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `actionConfig.maxResubmitsPerRun must be a non-negative integer string, got ${JSON.stringify(raw)}`,
    );
  }
  return value;
}

async function _resubmitUnreachableAttachments(args: {
  readonly ctx: ActionContext;
  readonly input: ItemsActionInput;
  readonly jurisdiction: string;
  readonly bodySlug: string;
  readonly candidates: readonly StrandedAttachmentForResubmit[];
}): Promise<{
  readonly jobIds: readonly string[];
  readonly failures: readonly ItemFailure[];
}> {
  const tenantId = args.input.watcher.tenantId;
  const categoryRaw = `${args.jurisdiction}.${args.bodySlug}.attachment`;

  if (!isMember(categoryRaw, CategorySlug)) {

    return { jobIds: _EMPTY_STRINGS, failures: _EMPTY_FAILURES };
  }
  if (args.candidates.length === 0) {
    return { jobIds: _EMPTY_STRINGS, failures: _EMPTY_FAILURES };
  }
  const category: CategorySlug = categoryRaw;

  const jobIds: string[] = [];
  const failures: ItemFailure[] = [];
  for (const attachment of args.candidates) {
    const outcome = await _submitOne(
      {

        key: `${attachment.downloadUrl}${pageSpanSuffix(attachment.pages)}`,
        title: attachment.rawTitle,
        url: attachment.downloadUrl,
        publishedAt: attachment.meetingDate,
        ...(attachment.pages !== null ? { pages: attachment.pages } : {}),

        metadata: Object.freeze({
          meetingDate: attachment.meetingDate,
          agendaItemNumber: attachment.agendaItemNumber,
          meetingName: attachment.meetingName,
        }),
        downloadAccess: OPEN_DOWNLOAD_ACCESS,
      },
      tenantId,
      category,
      args.input.watcherRunId,
      extractJobPriority(category, args.input.priority),
      args.ctx.extractClient,
    );
    if (outcome.ok) {
      jobIds.push(outcome.jobId);
    } else {

      failures.push(bodyFailure(`resubmit ${attachment.downloadUrl}`, outcome.error));
    }
  }
  return { jobIds: Object.freeze(jobIds), failures: Object.freeze(failures) };
}

export const redriveStrandedAttachmentsAction: ItemsActionFn = async (
  input,
  ctx,
) => {
  const { jurisdiction, bodySlug } = requireActionBody(input.actionConfig);
  const maxReopensPerRun = _decodeMaxReopensPerRun(
    input.actionConfig["maxReopensPerRun"],
  );
  const minMeetingAgeDays = _decodeMaxAgeDaysOverride(
    input.actionConfig["maxAgeDaysOverride"],
  );

  const maxResubmitsPerRun = _decodeMaxResubmitsPerRun(
    input.actionConfig["maxResubmitsPerRun"],
  );

  const txResult = await withTenantTransaction(
    ctx.pool,
    input.watcher.tenantId,
    async (client) => {
      await lockPrimaryElectionForBodyBySlug(
        client,
        input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      );
      const reopened = await reopenMeetingsWithStrandedAttachments(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
        minMeetingAgeDays,
        limit: maxReopensPerRun,
        watcherId: input.watcher.id,
      });
      const candidates =
        maxResubmitsPerRun === 0
          ? _EMPTY_CANDIDATES
          : await selectStrandedAttachmentsForResubmit(client, {
            tenantId: input.watcher.tenantId,
            jurisdiction,
            bodySlug,
            minMeetingAgeDays: _RESUBMIT_MIN_MEETING_AGE_DAYS,
            limit: maxResubmitsPerRun,
          });
      return { reopened, candidates };
    },
  );

  if (!txResult.ok) {

    const failure = bodyFailure(
      `redrive_stranded_attachments(${jurisdiction}.${bodySlug})`,
      formatErrorChain(new Error(txResult.error)),
    );
    return Object.freeze({
      type: "redrive_stranded_attachments",
      ...NO_ITEMS_HANDLED,
      failures: Object.freeze([failure]),
      reopenedMeetingCount: 0,
      reopenedMeetingIds: _EMPTY_NUMBERS,
      strandedAttachmentCount: 0,

      resubmittedAttachmentCount: 0,
    });
  }

  const { reopened, candidates } = txResult.value;
  let strandedAttachmentCount = 0;
  const reopenedMeetingIds: number[] = [];
  for (const meeting of reopened) {
    reopenedMeetingIds.push(meeting.meetingId);
    strandedAttachmentCount += meeting.strandedCount;
  }

  const resubmit = await _resubmitUnreachableAttachments({
    ctx,
    input,
    jurisdiction,
    bodySlug,
    candidates,
  });

  const result: RedriveStrandedAttachmentsActionResult = {
    type: "redrive_stranded_attachments",

    ...NO_ITEMS_HANDLED,
    jobIds: resubmit.jobIds,
    failures: resubmit.failures,
    reopenedMeetingCount: reopened.length,
    reopenedMeetingIds:
      reopenedMeetingIds.length === 0
        ? _EMPTY_NUMBERS
        : Object.freeze([...reopenedMeetingIds]),
    strandedAttachmentCount,
    resubmittedAttachmentCount: resubmit.jobIds.length,
  };
  return Object.freeze(result);
};
