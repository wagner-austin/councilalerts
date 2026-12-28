import { packetOutlineItemDocuments } from "../../parsers/agenda-pdf/packet-outline.js";
import { buildPacketReportAttachment, buildWrittenReportAttachment } from "../../parsers/agenda-pdf/printed-links.js";
import {
  OPEN_DOWNLOAD_ACCESS,
  buildCivicClerkAttachmentFileUrl,
  buildCivicClerkItemReportUrl,
} from "@councilalerts/civic-sources";
import { PLATFORM_POLICY } from "../../parsers/meeting/meeting-draft.js";
import type { PlatformPolicy } from "../../parsers/meeting/platform-adapter.js";
import type { PacketItemDocuments } from "../../parsers/agenda-pdf/packet-shape.js";
import type { ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";
import { htmlToVisibleText, type PdfOutlineEntry } from "@councilalerts/shared";
import type { CivicClerkAttachment, CivicClerkItemNode, CivicClerkItemReport } from "./decode.js";

export interface CivicClerkPacket {

  readonly url: string;

  readonly outline: readonly PdfOutlineEntry[];

  readonly pageCount: number;

  readonly agendaPages: number;
}

export interface CivicClerkAgenda {

  readonly items: readonly ParsedAgendaItem[];
}

interface WalkedNode {
  readonly node: CivicClerkItemNode;
  readonly title: string;
  readonly section: string | null;
}

function projectAttachment(
  attachment: CivicClerkAttachment,
  apiBase: string,
  classifyFile: PlatformPolicy["attachment"],
): ParsedAttachment {
  const title = htmlToVisibleText(attachment.fileName);
  return classifyFile({
    url: buildCivicClerkAttachmentFileUrl(apiBase, attachment.id),
    classificationUrl: attachment.mediaFileName.replace(/\.docx?$/i, ".pdf"),
    title,
    pages: null,
    downloadAccess: OPEN_DOWNLOAD_ACCESS,
  });
}

function fetchedReportAttachment(report: CivicClerkItemReport, apiBase: string, agendaId: number): ParsedAttachment {
  return buildWrittenReportAttachment(
    buildCivicClerkItemReportUrl(apiBase, agendaId, report.id),
    htmlToVisibleText(report.name),
  );
}

function packetReportNames(node: CivicClerkItemNode): readonly string[] {
  return node.reports.filter((report) => report.inPacket).map((report) => report.name);
}

export function civicClerkTreeListsPacketReport(nodes: readonly CivicClerkItemNode[]): boolean {
  return nodes.some((node) => packetReportNames(node).length > 0 || civicClerkTreeListsPacketReport(node.children));
}

export function civicClerkSectionsLifted(outline: readonly PdfOutlineEntry[]): readonly PdfOutlineEntry[] {
  return outline.flatMap((entry) =>
    entry.pageNumber === null
      ? civicClerkSectionsLifted(entry.children)
      : [{ ...entry, children: civicClerkSectionsLifted(entry.children) }],
  );
}

export function projectCivicClerkAgendaItems(
  nodes: readonly CivicClerkItemNode[],
  apiBase: string,
  agendaId: number,
  packet: CivicClerkPacket | null,
  classifyFile: PlatformPolicy["attachment"] = PLATFORM_POLICY.attachment,
): CivicClerkAgenda {
  const walked: WalkedNode[] = [];
  const walk = (level: readonly CivicClerkItemNode[], section: string | null): void => {
    for (const node of level) {
      const title = htmlToVisibleText(node.name);
      if (node.isSection && node.children.length > 0) {
        walk(node.children, title);
        continue;
      }
      walked.push({ node, title, section });
      walk(node.children, section);
    }
  };
  walk(nodes, null);
  const documents: ReadonlyMap<number, PacketItemDocuments> =
    packet === null
      ? new Map()
      : packetOutlineItemDocuments(
        civicClerkSectionsLifted(packet.outline),
        packet.pageCount,
        packet.agendaPages,
        walked.map(({ node, title }) => ({ numbers: [node.outlineNumber], title, reportNames: packetReportNames(node), text: "" })),
        [],
      ).documents;
  const items = walked.map(({ node, title, section }, index): ParsedAgendaItem => {
    const listed = packetReportNames(node).length > 0;
    const spans = listed && packet !== null ? (documents.get(index)?.reports ?? []) : [];
    const reports =
      packet !== null && spans.length > 0
        ? spans.map((report) => buildPacketReportAttachment(packet.url, report))
        : node.reports.filter((report) => report.written).map((report) => fetchedReportAttachment(report, apiBase, agendaId));
    return {
      number: node.outlineNumber.trim(),
      title,
      section,
      action: null,
      description: null,
      attachments: [...node.attachments.map((a) => projectAttachment(a, apiBase, classifyFile)), ...reports],
    };
  });
  return Object.freeze({ items: Object.freeze(items) });
}
