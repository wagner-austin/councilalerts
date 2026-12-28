import {
  decodeMinutesApprovalSource,
  extractAgendaDocumentLinkHints,
} from "@councilalerts/civic-sources";
import { formatErrorChain } from "@councilalerts/shared";
import {
  withTenantTransaction,
  linkApprovedMinutesForBody,
  linkDocumentCategoriesForBody,
  linkHeldMinutesForBody,
  linkMtgAgendasByUrl,
  linkMtgAttachmentsByUrl,
  linkMtgMinutesByUrl,
  linkDocumentRoleCategoriesForBody,
  lockPrimaryElectionForBodyBySlug,
  readUnlinkedAgendaDocsForBody,
  validateMinutesForBody,
} from "@councilalerts/db";
import type {
  AgendaAttachmentPrefixHint,
  AgendaLinkHintsInput,
  AgendaPlatformKeyHint,
  AgendaQueryParamHint,
  LinkMtgResult,
  UnlinkedAgendaDoc,
} from "@councilalerts/db";

import { requireActionBody } from "./action-body.js";
import { NO_ITEMS_HANDLED, bodyFailure } from "./item-failures.js";
import type {
  ItemsActionFn,
  LinkMeetingDocumentsActionResult,
} from "./types/index.js";

const _EMPTY_NUMBERS: readonly number[] = Object.freeze([]);

const _EMPTY_STRINGS: readonly string[] = Object.freeze([]);

const _EMPTY_FAILURES: readonly never[] = Object.freeze([]);

const _NO_LINKS: LinkMtgResult = Object.freeze({ linkedCount: 0, linkedIds: _EMPTY_NUMBERS });

function buildAgendaLinkHints(
  docs: readonly UnlinkedAgendaDoc[],
): AgendaLinkHintsInput {
  const platformKeys: AgendaPlatformKeyHint[] = [];
  const agendaUrlQueryParams: AgendaQueryParamHint[] = [];
  const attachmentUrlPrefixes: AgendaAttachmentPrefixHint[] = [];
  for (const doc of docs) {
    const derived = extractAgendaDocumentLinkHints(doc.source);
    for (const key of derived.platformKeys) {
      platformKeys.push({
        documentId: doc.documentId,
        keyType: key.keyType,
        keyValue: key.keyValue,
      });
    }
    for (const param of derived.agendaUrlQueryParams) {
      agendaUrlQueryParams.push({
        documentId: doc.documentId,
        paramName: param.paramName,
        paramValue: param.paramValue,
      });
    }
    for (const prefix of derived.attachmentUrlPrefixes) {
      attachmentUrlPrefixes.push({ documentId: doc.documentId, prefix });
    }
  }
  return { platformKeys, agendaUrlQueryParams, attachmentUrlPrefixes };
}

export const linkMeetingDocumentsAction: ItemsActionFn = async (
  input,
  ctx,
) => {
  const { jurisdiction, bodySlug } = requireActionBody(input.actionConfig);
  const approvals = decodeMinutesApprovalSource(
    input.watcher.sourceConfig,
    "minutesApprovalLoneReport",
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
      const attachments = await linkMtgAttachmentsByUrl(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      });
      const unlinkedAgendas = await readUnlinkedAgendaDocsForBody(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      });
      const agendas = await linkMtgAgendasByUrl(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
        hints: buildAgendaLinkHints(unlinkedAgendas),
      });
      const minutes = await linkMtgMinutesByUrl(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      });

      const approved =
        approvals === null
          ? _NO_LINKS
          : await linkApprovedMinutesForBody(client, {
            tenantId: input.watcher.tenantId,
            jurisdiction,
            bodySlug,
            approvals,
          });

      await validateMinutesForBody(client, {
        tenantId: input.watcher.tenantId, jurisdiction, bodySlug,
      });

      const heldMinutes = await linkHeldMinutesForBody(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      });

      const categories = await linkDocumentCategoriesForBody(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      });

      const roles = await linkDocumentRoleCategoriesForBody(client, {
        tenantId: input.watcher.tenantId,
        jurisdiction,
        bodySlug,
      });
      return { attachments, agendas, minutes, approved, heldMinutes, categories, roles };
    },
  );

  if (!txResult.ok) {

    const failure = bodyFailure(
      `link_meeting_documents(${jurisdiction}.${bodySlug})`,
      formatErrorChain(new Error(txResult.error)),
    );
    return Object.freeze({
      type: "link_meeting_documents",
      ...NO_ITEMS_HANDLED,
      failures: Object.freeze([failure]),
      linkedAttachmentCount: 0,
      linkedAttachmentIds: _EMPTY_NUMBERS,
      linkedAgendaCount: 0,
      linkedAgendaIds: _EMPTY_NUMBERS,
      linkedMinutesCount: 0,
      linkedMinutesIds: _EMPTY_NUMBERS,
      linkedApprovedMinutesCount: 0,
      linkedApprovedMinutesIds: _EMPTY_NUMBERS,
      linkedHeldMinutesCount: 0,
      linkedHeldMinutesIds: _EMPTY_NUMBERS,
      linkedCategoryCount: 0,
      linkedCategoryDocumentIds: _EMPTY_STRINGS,
      linkedRoleCategoryCount: 0,
      linkedRoleCategoryDocumentIds: _EMPTY_STRINGS,
      unlinkedRoleCategoryCount: 0,
      unlinkedRoleCategoryDocumentIds: _EMPTY_STRINGS,
    });
  }

  const result: LinkMeetingDocumentsActionResult = {
    type: "link_meeting_documents",
    ...NO_ITEMS_HANDLED,
    failures: _EMPTY_FAILURES,
    linkedAttachmentCount: txResult.value.attachments.linkedCount,
    linkedAttachmentIds:
      txResult.value.attachments.linkedCount === 0
        ? _EMPTY_NUMBERS
        : Object.freeze([...txResult.value.attachments.linkedIds]),
    linkedAgendaCount: txResult.value.agendas.linkedCount,
    linkedAgendaIds:
      txResult.value.agendas.linkedCount === 0
        ? _EMPTY_NUMBERS
        : Object.freeze([...txResult.value.agendas.linkedIds]),
    linkedMinutesCount: txResult.value.minutes.linkedCount,
    linkedMinutesIds:
      txResult.value.minutes.linkedCount === 0
        ? _EMPTY_NUMBERS
        : Object.freeze([...txResult.value.minutes.linkedIds]),
    linkedApprovedMinutesCount: txResult.value.approved.linkedCount,
    linkedApprovedMinutesIds: txResult.value.approved.linkedIds,
    linkedHeldMinutesCount: txResult.value.heldMinutes.linkedCount,
    linkedHeldMinutesIds: txResult.value.heldMinutes.linkedIds,
    linkedCategoryCount: txResult.value.categories.linkedCount,
    linkedCategoryDocumentIds:
      txResult.value.categories.linkedCount === 0
        ? _EMPTY_STRINGS
        : Object.freeze([...txResult.value.categories.linkedDocumentIds]),
    linkedRoleCategoryCount: txResult.value.roles.linkedCount,
    linkedRoleCategoryDocumentIds:
      txResult.value.roles.linkedCount === 0
        ? _EMPTY_STRINGS
        : Object.freeze([...txResult.value.roles.linkedDocumentIds]),
    unlinkedRoleCategoryCount: txResult.value.roles.unlinkedCount,
    unlinkedRoleCategoryDocumentIds: txResult.value.roles.unlinkedDocumentIds,
  };
  return result;
};
