import { describe, expect, it } from "vitest";
import { AttachmentKind, OPEN_DOWNLOAD_ACCESS, type ParsedAttachment } from "@councilalerts/civic-sources";
import { granicusListedFiles } from "../../../../src/parsers/meeting/granicus-structural/cross-event.js";

function document(title: string, url: string): ParsedAttachment {
  return { url, title, attachmentType: AttachmentKind.StaffReport, content: null, vaultDocId: null, pages: null, downloadAccess: OPEN_DOWNLOAD_ACCESS };
}
const REPORT = document("Staff Report", "https://sample.invalid/MetaViewer.php?event_id=2960&meta_id=1");
const LATE = document("Late Communication", "https://sample.invalid/MetaViewer.php?event_id=2960&meta_id=2");

describe("granicusListedFiles", () => {
  it("reports an unread list as a named fault, distinct from a read empty list", () => {
    expect(granicusListedFiles(null, [], "2960", null, "https://sample.invalid/agenda")).toEqual({
      kind: "failed", sourceUrl: "https://sample.invalid/agenda", reason: "source_document_list_unread",
    });
    expect(granicusListedFiles([], [], "2960", null, null)).toEqual({ kind: "read", files: [], omissions: [] });
  });
  it("preserves page order and shared-reader evidence even when no item holds the file", () => {
    expect(granicusListedFiles([REPORT, LATE], [], "2960", null, null)).toEqual({
      kind: "read", files: [{ kind: "parsed", file: REPORT }, { kind: "parsed", file: LATE }], omissions: [],
    });
  });
  it("names eleven synthetic foreign links once, including links found only under an item", () => {

    const foreign = Array.from({ length: 11 }, (_, index) => document(
      `Neighbour report ${index + 1}`, `https://sample.invalid/MetaViewer.php?event_id=2961&meta_id=${index}`,
    ));
    const items = [{ number: "1", title: "Report", section: null, action: null, description: null, attachments: foreign }];
    expect(granicusListedFiles([REPORT, ...foreign.slice(0, 10)], items, "2960", null, null)).toEqual({
      kind: "read", files: [{ kind: "parsed", file: REPORT }],
      omissions: foreign.map((file) => ({ title: file.title, url: file.url, reason: "different_meeting" })),
    });
  });
});
