import { describe, expect, it } from "vitest";
import { makeHeadersDownloadAccess } from "../../../src/parsers/download-access.js";
import { AttachmentKind, freshAttachment } from "../../../src/index.js";

describe("freshAttachment", () => {
  const access = makeHeadersDownloadAccess({ "User-Agent": "fixture" });
  const file = {
    url: "https://example.test/report.pdf",
    title: "Staff Report",
    attachmentType: AttachmentKind.StaffReport,
    downloadAccess: access,
  };

  it("is the whole file, unread and unlinked, with the access the parser named", () => {
    const attachment = freshAttachment(file);
    expect(attachment).toEqual({
      url: "https://example.test/report.pdf",
      title: "Staff Report",
      attachmentType: "staff_report",
      content: null,
      vaultDocId: null,
      pages: null,
      downloadAccess: access,
    });
    expect(Object.isFrozen(attachment)).toBe(true);
  });

  it("is a span of the file when the parser names one", () => {
    expect(freshAttachment(file, { first: 9, last: 11 }).pages).toEqual({ first: 9, last: 11 });
  });
});
