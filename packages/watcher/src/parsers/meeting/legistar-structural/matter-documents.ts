import { AttachmentKind, OPEN_DOWNLOAD_ACCESS } from "@councilalerts/civic-sources";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { legistarGatewayMatterId } from "../../../clients/legistar/gateway-matter.js";
import type { LegistarClient } from "../../../clients/legistar/client.js";
import type { LegistarMatterAttachment } from "../../../clients/legistar/types.js";
import type { PrintedAgenda } from "../../agenda-pdf/printed-notice.js";
import { PLATFORM_POLICY } from "../meeting-draft.js";
import type { PlatformPolicy } from "../platform-adapter.js";

export function projectAttachmentToParsedAttachment(
  att: LegistarMatterAttachment,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): ParsedAttachment {
  return classifyFile({
    url: att.hyperlink,
    classificationUrl: att.hyperlink,
    title: att.name,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

export async function readMatterDocuments(
  client: LegistarClient,
  matterId: number,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): Promise<readonly LegistarMatterAttachment[]> {
  const files = await client.getMatterAttachments(matterId);
  if (files.some((file) => projectAttachmentToParsedAttachment(file, classifyFile).attachmentType === AttachmentKind.StaffReport)) {
    return files;
  }
  const report = await client.getMatterReport(matterId);
  return report === null ? files : [report, ...files];
}

export function printedMatterIds(printed: PrintedAgenda): readonly number[] {
  const ids = printed.items.flatMap((item) =>
    item.attachments.flatMap((attachment) => {
      const id = legistarGatewayMatterId(attachment.url);
      return id === null ? [] : [id];
    }),
  );
  return [...new Set(ids)];
}

export function projectPrintedItems(
  printed: PrintedAgenda,
  documentsByMatterId: ReadonlyMap<number, readonly LegistarMatterAttachment[]>,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): readonly ParsedAgendaItem[] {
  return Object.freeze(
    printed.items.map((item) =>
      Object.freeze({
        ...item,
        attachments: Object.freeze(
          item.attachments.flatMap((attachment) => {
            const id = legistarGatewayMatterId(attachment.url);
            if (id === null) {
              return [attachment];
            }
            const docs = documentsByMatterId.get(id);
            if (docs === undefined) {
              throw new Error(`LEGISTAR_MATTER_DOCUMENTS_MISSING: key ${JSON.stringify(id)} not found in documentsByMatterId`);
            }
            return docs.map((att) => projectAttachmentToParsedAttachment(att, classifyFile));
          }),
        ),
      }),
    ),
  );
}
