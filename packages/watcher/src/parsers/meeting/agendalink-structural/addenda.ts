import { agendaLinkFileItem } from "../../../clients/agendalink/files.js";
import { buildPacketExhibitAttachment } from "../../agenda-pdf/printed-packet.js";
import { buildPacketReportAttachment } from "../../agenda-pdf/printed-links.js";
import type { AgendaLinkAddendumReading } from "../../../clients/agendalink/addendum.js";
import type { AgendaLinkAgenda } from "../../../clients/agendalink/agenda.js";
import type { AgendaLinkClient } from "../../../clients/agendalink/client.js";
import type { AgendaLinkFile } from "../../../clients/agendalink/files.js";
import type { AgendaLinkMeeting } from "../../../clients/agendalink/listing.js";
import type { AgendaLinkPacketReading } from "../../../clients/agendalink/packet.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { createStructuredLogger } from "@councilalerts/shared";

const log = createStructuredLogger("watcher");

export interface ReadAddendum {
  readonly file: AgendaLinkFile;
  readonly reading: AgendaLinkAddendumReading;
}

export function readingAttachments(url: string, reading: AgendaLinkPacketReading, index: number): readonly ParsedAttachment[] {
  const documents = reading.documents.get(index);
  return documents === undefined
    ? []
    : [
      ...documents.reports.map((report) => buildPacketReportAttachment(url, report)),
      ...documents.exhibits.map((exhibit) => buildPacketExhibitAttachment(url, exhibit)),
    ];
}

export function itemAction(actions: readonly string[]): string | null {
  return actions.length === 0 ? null : actions.join("\n");
}

export function insertAddedItems(items: ParsedAgendaItem[], addenda: readonly ReadAddendum[], itemCount: number): void {
  for (const { file, reading } of addenda) {
    reading.added.forEach((added, k) => {
      const item: ParsedAgendaItem = {
        number: added.number,
        title: added.title,
        section: added.section,
        action: itemAction(added.actions),
        description: null,
        attachments: [
          buildPacketExhibitAttachment(file.url, { title: file.name, pages: reading.agendaPages }),
          ...readingAttachments(file.url, reading.reading, itemCount + k),
        ],
      };
      let at = items.length;
      items.forEach((other, index) => {
        if (other.section === item.section) {
          at = index + 1;
        }
      });
      items.splice(at, 0, item);
    });
  }
}

export async function readAddenda(
  client: AgendaLinkClient,
  meeting: AgendaLinkMeeting,
  agenda: AgendaLinkAgenda,
  jurisdiction: string,
): Promise<readonly ReadAddendum[]> {
  const addenda: ReadAddendum[] = [];
  for (const file of agenda.files.filter((f) => agendaLinkFileItem(f.name, agenda.items) === null)) {
    const reading = await client.readAddendum(file, meeting.date, agenda.items);
    if (reading !== null) {
      log(
        "info",
        `agendalink[${jurisdiction}]: ${meeting.date} ${meeting.id}'s "${file.name}" is an addendum adding ${reading.added.map((item) => item.number).join(", ")}`,
      );
      addenda.push({ file, reading });
    }
  }
  return addenda;
}
