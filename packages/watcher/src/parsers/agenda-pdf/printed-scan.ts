import { itemizeScanPdf } from "./agenda.js";
import { printedAgendaOf } from "./printed-links.js";
import type { PrintedLinkAttachmentBuilder, PrintedPacket } from "./printed-links.js";
import type { PrintedAgenda } from "./printed-notice.js";

export async function itemizePrintedScan(
  bytes: Uint8Array,
  buildAttachment: PrintedLinkAttachmentBuilder,
  packet: PrintedPacket | null,
): Promise<PrintedAgenda> {
  return printedAgendaOf(await itemizeScanPdf(bytes), bytes, buildAttachment, packet);
}
