import { describe, expect, it } from "vitest";

import { AttachmentKind } from "@councilalerts/civic-sources";
import { classifyAttachment } from "../../../src/parsers/meeting/attachment-kind.js";

describe("classifyAttachment", () => {

  it("classifies presentations, spreadsheets, images and audio by URL path extension, ignoring query strings", () => {
    expect(classifyAttachment("Slides", "https://x.com/slides.pptx")).toBe(AttachmentKind.Presentation);
    expect(classifyAttachment("Slides", "https://x.com/slides.ppt?token=abc")).toBe(AttachmentKind.Presentation);
    expect(classifyAttachment("Budget", "https://x.com/budget.xlsx")).toBe(AttachmentKind.Spreadsheet);
    expect(classifyAttachment("Budget", "https://x.com/budget.xls?v=2")).toBe(AttachmentKind.Spreadsheet);
    expect(classifyAttachment("Data", "https://x.com/data.csv")).toBe(AttachmentKind.Spreadsheet);
    expect(classifyAttachment("Render", "https://x.com/render.png")).toBe(AttachmentKind.Image);
    expect(classifyAttachment("Photo", "https://x.com/photo.jpg")).toBe(AttachmentKind.Image);
    expect(classifyAttachment("Photo", "https://x.com/photo.jpeg")).toBe(AttachmentKind.Image);
    expect(classifyAttachment("Animation", "https://x.com/anim.gif")).toBe(AttachmentKind.Image);
    expect(classifyAttachment("Recording", "https://x.com/rec.mp3")).toBe(AttachmentKind.Audio);
    expect(classifyAttachment("Recording", "https://x.com/rec.wav")).toBe(AttachmentKind.Audio);
    expect(classifyAttachment("Recording", "https://x.com/rec.m4a?sig=1")).toBe(AttachmentKind.Audio);
  });

  it("Tier 1 URL extension beats MetaViewer fallback and staff-report title when file is actually .pptx", () => {
    expect(
      classifyAttachment(
        "Staff Report and Presentation",
        "https://irvine.granicus.com/MetaViewer.php/deck.pptx?id=1",
      ),
    ).toBe(AttachmentKind.Presentation);
  });

  it("classifies PowerPoint, presentation, slides and spreadsheet title hints on opaque URLs", () => {
    expect(classifyAttachment("2.1 PowerPoint", "https://irvine.granicus.com/MetaViewer.php?id=1")).toBe(
      AttachmentKind.Presentation,
    );
    expect(classifyAttachment("Council Presentation", "https://irvine.granicus.com/MetaViewer.php?id=2")).toBe(
      AttachmentKind.Presentation,
    );
    expect(classifyAttachment("Powerpoint slides", "https://x.com")).toBe(AttachmentKind.Presentation);
    expect(classifyAttachment("Q3 spreadsheet", "https://irvine.granicus.com/MetaViewer.php?id=3")).toBe(
      AttachmentKind.Spreadsheet,
    );
    expect(classifyAttachment("Excel Model", "https://irvine.granicus.com/MetaViewer.php?id=4")).toBe(
      AttachmentKind.Spreadsheet,
    );
  });

  it("classifies staff reports, council report numbers, closing SR and abbreviated resolutions", () => {
    const escribeUrl = "https://pub-yorbalinda.escribemeetings.com/FileStream.ashx?DocumentId=1";
    expect(classifyAttachment("Staff Report", "https://x.com/doc.pdf")).toBe(AttachmentKind.StaffReport);
    expect(classifyAttachment("Document", "https://x.com/staff-report.pdf")).toBe(AttachmentKind.StaffReport);
    expect(classifyAttachment("Resolution No. 2026-01", "https://x.com/r.pdf")).toBe(AttachmentKind.Resolution);
    expect(classifyAttachment("Resolution Staff Report", "https://x.com/r.pdf")).toBe(AttachmentKind.StaffReport);

    expect(
      [
        "Contract Extensions - CC-Public Works-21-101.pdf",
        "Treasurers Report - Sept 2024 - CC-FIN-24-051.pdf",
        "AWARD OF CONTRACT SAS CONST. SR",
        "AP CHECK REGISTER SR.pdf",
        "RES NOS. 2020-5693 & 5694 ENGINEERS RPT SR",
        "Attachment 2 - Res No. 2024-5924.pdf",
        "Attachment 1 - Ord No. 2024-1112.pdf",
        "Attachment 1 - Reso No. 2026-6007 WBS SLA_Final.pdf",

        "3.10 Second Reading and Adoption of Ordinance No. 2611",
        "8A - 2nd Reading Ord. No. 1176 Amending Title 5 B.License",
        "SR 91 Corridor Improvement Exhibit.pdf",
        "Response to Comments.pdf",
      ].map((title) => classifyAttachment(title, escribeUrl)),
    ).toEqual([
      AttachmentKind.StaffReport,
      AttachmentKind.StaffReport,
      AttachmentKind.StaffReport,
      AttachmentKind.StaffReport,
      AttachmentKind.StaffReport,
      AttachmentKind.Resolution,
      AttachmentKind.Resolution,
      AttachmentKind.Resolution,
      AttachmentKind.Other,
      AttachmentKind.Other,
      AttachmentKind.Other,
      AttachmentKind.Correspondence,
    ]);
  });

  it("classifies plain .docx/.doc URLs and 'word doc' titles without semantic role as document", () => {
    expect(classifyAttachment("Memo", "https://x.com/memo.docx")).toBe(AttachmentKind.Document);
    expect(classifyAttachment("Memo", "https://x.com/memo.doc")).toBe(AttachmentKind.Document);
    expect(classifyAttachment("Draft Word Doc", "https://irvine.granicus.com/MetaViewer.php?id=5")).toBe(
      AttachmentKind.Document,
    );
  });

  it("falls back to staff_report on opaque MetaViewer URLs and other otherwise", () => {
    expect(classifyAttachment("1.1", "https://irvine.granicus.com/MetaViewer.php?id=1")).toBe(
      AttachmentKind.StaffReport,
    );
    expect(classifyAttachment("Some Document", "https://x.com/doc.pdf")).toBe(AttachmentKind.Other);
  });

  describe("disagreement cases between former classifiers (verified from production file contents)", () => {
    it("keeps semantic staff_report and resolution on Word uploads (Fullerton & San Clemente Legistar)", () => {

      expect(
        classifyAttachment(
          "121526 CLK Reorganization Agenda Report",
          "https://legistarweb-production.s3.amazonaws.com/uploads/attachment/pdf/fullerton/260f1be8.doc",
        ),
      ).toBe(AttachmentKind.StaffReport);

      expect(
        classifyAttachment(
          "Ratification Resolution of City Manager's Emergency Proclamation Norte Fire.docx",
          "https://legistarweb-production.s3.amazonaws.com/uploads/attachment/pdf/san-clemente/96d3b8a9.docx",
        ),
      ).toBe(AttachmentKind.Resolution);
    });

    it("classifies singular Agenda Report and plural Staff Reports as staff_report, but not Dana Point's plural Agenda Reports folder on minutes", () => {

      expect(
        classifyAttachment(
          "Agenda Report",
          "https://losalamitosca.api.civicclerk.com/v1/Meetings/GetMeetingFileStream(fileId=4808,plainText=false)",
        ),
      ).toBe(AttachmentKind.StaffReport);

      expect(classifyAttachment("2023 Agenda Report and Materials", "https://x.com/123.pdf")).toBe(
        AttachmentKind.StaffReport,
      );

      expect(
        classifyAttachment(
          "Agenda and Staff Reports for Regular City Council Meeting on April 15, 2025",
          "https://x.com/ViewFile/Agenda/_04152025",
        ),
      ).toBe(AttachmentKind.StaffReport);

      expect(
        classifyAttachment(
          "02. CC Meeting Minutes 11-04-2025 - Agenda Reports - 11/18/2025",
          "https://weblink.danapoint.org/WebLink/DocView.aspx?id=123",
        ),
      ).toBe(AttachmentKind.Other);
    });

    it("classifies head ordinances as resolution while leaving ordinance exhibits and mid-title item reports as other", () => {

      expect(classifyAttachment("Ordinance No. 14-26", "https://x.com/ord.pdf")).toBe(AttachmentKind.Resolution);
      expect(classifyAttachment("Attachment 2 Ordinance No. 03-26", "https://x.com/ord.pdf")).toBe(
        AttachmentKind.Resolution,
      );

      expect(classifyAttachment("Att #1 Ordinance No. 4352", "https://x.com/ord.pdf")).toBe(
        AttachmentKind.Resolution,
      );

      expect(classifyAttachment("Attachment 1 - Ordinance 2026-262", "https://x.com/ord.pdf")).toBe(
        AttachmentKind.Resolution,
      );
      expect(classifyAttachment("Attachment 5 - Ordinance (DA)", "https://x.com/ord.pdf")).toBe(
        AttachmentKind.Resolution,
      );

      expect(classifyAttachment("Attachment A - Ordinance", "https://x.com/ord.pdf")).toBe(
        AttachmentKind.Resolution,
      );

      expect(classifyAttachment("Attachment 5 - Ordinance (DA)_Exhibit A DA", "https://x.com/exh.pdf")).toBe(
        AttachmentKind.Other,
      );

      expect(
        classifyAttachment(
          "3.3 Second Reading and Adoption of Ordinance No. 2644, Approving a Zoning Map Amendment",
          "https://x.com/item.pdf",
        ),
      ).toBe(AttachmentKind.Other);
    });

    it("does not classify 'motion' or 'promotional' as resolution", () => {

      expect(
        classifyAttachment("Exhibit B - Brea Arts Corporation Summary of Promotional Activities.pdf", "https://x.com/ex.pdf"),
      ).toBe(AttachmentKind.Other);

      expect(
        classifyAttachment("Att #1 June 2024 HB In Motion: Mobility Implementation Plan", "https://x.com/mip.pdf"),
      ).toBe(AttachmentKind.Other);

      expect(classifyAttachment("Motion to Waive", "https://lakeforest.primegov.com/meeting/attachment/14664.pdf")).toBe(
        AttachmentKind.Other,
      );
    });

    it("classifies public comments and emails as correspondence across all platforms", () => {

      expect(classifyAttachment("12-14 SC - Public Comments", "https://x.com/comments.pdf")).toBe(
        AttachmentKind.Correspondence,
      );

      expect(
        classifyAttachment("Email from Alex Chen", "https://sealbeach.primegov.com/meeting/attachment/6868.pdf"),
      ).toBe(AttachmentKind.Correspondence);

      expect(
        classifyAttachment("Attachment 13 - Email From Applicant Requesting Extension", "https://x.com/mail.pdf"),
      ).toBe(AttachmentKind.Correspondence);
      expect(classifyAttachment("6/7/22 Sup Com - 2 Emails", "https://x.com/mail.pdf")).toBe(
        AttachmentKind.Correspondence,
      );
      expect(classifyAttachment("Emailed Notice", "https://x.com/mail.pdf")).toBe(AttachmentKind.Correspondence);
    });

    it("prefers resolution over side-letter correspondence and staff/agenda report over non-.pptx presentation", () => {

      expect(classifyAttachment("Resolution - Ratifying Side Letter", "https://x.com/res.pdf")).toBe(
        AttachmentKind.Resolution,
      );

      expect(
        classifyAttachment(
          "Budget Workshop Agenda Report and Staff Presentation",
          "https://lagunabeach.granicus.com/MetaViewer.php?view_id=3&clip_id=2347&meta_id=193375",
        ),
      ).toBe(AttachmentKind.StaffReport);

      expect(
        classifyAttachment(
          "Attachment 1 - Staff Report and Presentation from June 14, 2023 Meeting",
          "https://x.com/sr.pdf",
        ),
      ).toBe(AttachmentKind.StaffReport);
    });

    it("classifies slides, .PPT title hints, URL format extensions and abbreviated Reso. No. on Legistar/PrimeGov", () => {

      expect(
        classifyAttachment("CM Dept Budget Workshop Slides FINAL", "https://sealbeach.primegov.com/meeting/attachment/9073.pdf"),
      ).toBe(AttachmentKind.Presentation);
      expect(
        classifyAttachment("SealBeach_CouncilWorkshop_2021.PPT", "https://sealbeach.primegov.com/meeting/attachment/5892.pdf"),
      ).toBe(AttachmentKind.Presentation);
      expect(classifyAttachment("slides.pptx", "https://x.com/View.ashx?M=F&ID=1")).toBe(AttachmentKind.Presentation);

      expect(
        classifyAttachment(
          "111726 CED Tobacco Code Amendments PPT",
          "https://legistarweb-production.s3.amazonaws.com/uploads/attachment/pdf/fullerton/04348ed8.pptx",
        ),
      ).toBe(AttachmentKind.Presentation);
      expect(
        classifyAttachment(
          "11-2 SC Public Comment - 2024 Profit and Loss Detail",
          "https://legistarweb-production.s3.amazonaws.com/uploads/attachment/pdf/huntingtonbeach/8fe95a00.xlsx",
        ),
      ).toBe(AttachmentKind.Spreadsheet);

      expect(
        classifyAttachment(
          "Attachment 2 - Reso. No. 5348 -- 05272026 Declaring the Existence of a Local Emergency",
          "https://x.com/5e0ae79a.pdf",
        ),
      ).toBe(AttachmentKind.Resolution);
    });

    it("defaults plain unmatched PDFs to other (not document) so mtg_attachment_kind can inspect page 1", () => {
      expect(classifyAttachment("Minutes - December 12, 2023", "https://x.com/file.pdf")).toBe(AttachmentKind.Other);
      expect(classifyAttachment("Proclamation", "https://x.com/View.ashx?M=F&ID=2")).toBe(AttachmentKind.Other);
      expect(classifyAttachment("Exhibit A", "https://x.com/exhibit.pdf")).toBe(AttachmentKind.Other);
    });
  });
});
