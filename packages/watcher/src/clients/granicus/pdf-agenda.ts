import { agendaDocumentsOf, buildMetaViewerAttachment } from "./dom-helpers.js";
import { itemizeLinkedAgenda } from "../../parsers/agenda-pdf/printed-links.js";
import { legistarGatewayMatterId } from "../legistar/gateway-matter.js";
import type { MeetingType, ParsedAgendaItem } from "@councilalerts/civic-sources";

import type { AgendaPage } from "./agenda-walker.js";

export interface PrintedAgendaPage extends AgendaPage {

  readonly notice: MeetingType | null;
}

function withoutMatterLinks(items: readonly ParsedAgendaItem[]): readonly ParsedAgendaItem[] {
  return Object.freeze(
    items.map((item) =>
      Object.freeze({
        ...item,
        attachments: Object.freeze(item.attachments.filter((attachment) => legistarGatewayMatterId(attachment.url) === null)),
      }),
    ),
  );
}

export async function itemizePdfAgenda(bytes: Uint8Array, baseUrl: string): Promise<PrintedAgendaPage> {
  const agenda = await itemizeLinkedAgenda(bytes, (href, text) => buildMetaViewerAttachment(href, text, baseUrl));
  return Object.freeze({
    items: withoutMatterLinks(agenda.items),
    documents: agendaDocumentsOf(
      agenda.links.map((link) => ({ href: link.url, text: link.text })),
      baseUrl,
    ),
    notice: agenda.notice,
    sitting: agenda.sitting,
  });
}
