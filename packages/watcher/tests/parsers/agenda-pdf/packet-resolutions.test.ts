import { describe, expect, it } from "vitest";

import {
  opensLikeResolution,
  resolutionOutline,
} from "../../../src/parsers/agenda-pdf/packet-resolutions.js";
import {
  reportOutline,
  unbookmarkedOutline,
} from "../../../src/parsers/agenda-pdf/report-first-pages.js";

const PAGE_5 =
  "RESOLUTION NO.\nA RESOLUTION OF THE CITY COUNCIL OF THE CITY OF\nCLASSIFICATION, COMPENSATION AND TERMS OF\nEMPLOYMENT FOR THE FOUNTAIN VALLEY PEACE\nFOUNTAIN\nVALLEY\nRELATING\nTO\nTHE\nOFFICERS' MANAGEMENT UNIT.\nWHEREAS, representatives of the City of Fountain Valley and the Peace Officers'\nManagement Unit have negotiated in good faith to reach an agreement to provide certain\nclassifications of City employees with adjustments to salary and other benefits pursuant\nto Government Code Section 3500 et seq; and\nWHEREAS, said n";

const PAGE_6 =
  "SECTION 3. VACATION ACCRUAL. The new vacation accrual rates will be:\nLength of Service\nHours Accrued Per Pay Period\n(based upon 26 pay periods annually)\n3.08 hours (80 hours total)\n4.62 hours (120 hours total)\n5.38 hours (140 hours total)\n6.15 hours (160 hours total)\n6.92 hours (180 hours total)\n7.69 hours (200 hours total)\nDate of Hire I 1 year\n2-5 years\n6-9 years\n10-11 years\n12-14 years\n15 years or more\nSECTION 4. The City Manager is authorized to execute the Memorandum of\nUnderstanding between the City of Founta";

const PAGE_10_CITATION =
  "-the City Manager of the City\nof Fountain Valley and representatives of the POMU agree as follows:\nLieutenant and Captain.\nARTICLE 1 - RECOGNITION\nPursuant to Government Code Section 3500 et seq. and Resolution No. 9379 of the City\nCouncil of the City of Fountain Valley Employer-Employee Relations Resolution), the\nCity";

const PAGE_49 =
  "RESOLUTION NO.\nA RESOLUTION OF THE CITY COUNCIL OF THE CITY OF\nCLASSIFICATION, COMPENSATION AND TERMS OF\nEMPLOYMENT OF INDIVIDUALLY REPRESENTED\nFOUNTAIN\nVALLEY\nRELATING\nTO\nTHE\nBATTALION CHIEFS.\nWHEREAS, representatives of the City of Fountain Valley and Individually\nRepresented Battalion Chiefs have negotiated in good faith to reach an agreement to\nprovide certain classifications of City employees with adjustments to salary and other\nbenefits pursuant to Government Code Section 3500 et seq; and\nWHEREAS, said negoti";

const PAGE_105 =
  "RESOLUTION NO.\nA RESOLUTION OF THE CITY COUNCIL OF THE CITY OF\nFOUNTAIN VALLEY RELATING TO THE CLASSIFICATION,\nCOMPENSATION, AND TERMS AND CONDITIONS OF\nEMPLOYMENT OF ADMINISTRATIVE OFFICERS OF THE\nCITY, AND SUPERSEDING ALL PROVISIONS CONTAINED\nIN RESOLUTION NO. XXX WHICH PERTAIN TO\nADMINISTRATIVE OFFICERS.\nWHEREAS, The City of Fountain Valley has non-represented Administrative\nOfficers also referred to as Department Directors; and\nWHEREAS, the City desires to include in one comprehensive document the current\nbenef";

const PAGE_143 =
  "RESOLUTION NO.\nA RESOLUTION OF THE CITY COUNCIL OF THE CITY OF\nCLASSIFICATION, COMPENSATION AND TERMS OF\nEMPLOYMENT FOR THE FOUNTAIN VALLEY POLICE\nFOUNTAIN\nVALLEY\nRELATING\nTO\nTHE\nOFFICERS' ASSOCIATION.\nWHEREAS, representatives of the City of Fountain Valley and the Police Officers'\nAssociation have negotiated in good faith to reach an agreement to provide certain\nclassifications of City employees with adjustments to salary and other benefits pursuant\nto Government Code Section 3500 et seq; and\nWHEREAS, said negotia";

const PAGE_144 =
  "SECTION 3. VACATION ACCRUAL. The new vacation accrual rates will be:\nLength of Service\nHours Accrued Per Pay Period\n(based upon 26 pay periods annually)\n3.08 hours (80 hours total)\n4.62 hours (120 hours total)\n5.38 hours (140 hours total)\n6.15 hours (160 hours total)\n6.92 hours (180 hours total)\n7.69 hours (200 hours total)\nDate of Hire - 1 year\n2-5 years\n6-9 years\n10-11 years\n12-14 years\n15 years or more\nSECTION 4. The City Manager is authorized to execute the Memorandum of\nUnderstanding between the City of Founta";

const PACKET: ReadonlyMap<number, string> = new Map([
  [143, PAGE_143],
  [5, PAGE_5],
  [6, PAGE_6],
  [10, PAGE_10_CITATION],
  [49, PAGE_49],
  [105, PAGE_105],
  [144, PAGE_144],
]);

describe("opensLikeResolution", () => {
  it("reads each resolution's first page as one", () => {
    expect([PAGE_5, PAGE_49, PAGE_105, PAGE_143].map(opensLikeResolution)).toEqual([true, true, true, true]);
  });

  it("reads neither a resolution's later page nor a page citing one as a first page", () => {
    expect([PAGE_6, PAGE_10_CITATION, PAGE_144].map(opensLikeResolution)).toEqual([false, false, false]);
  });
});

describe("resolutionOutline", () => {
  it("bookmarks each resolution's first page in page order, titled to its recitals", () => {
    expect(resolutionOutline(PACKET)).toEqual([
      {
        title:
          "A RESOLUTION OF THE CITY COUNCIL OF THE CITY OF CLASSIFICATION, COMPENSATION AND TERMS OF EMPLOYMENT FOR THE FOUNTAIN VALLEY PEACE FOUNTAIN VALLEY RELATING TO THE OFFICERS' MANAGEMENT UNIT.",
        pageNumber: 5,
        children: [],
      },
      {
        title:
          "A RESOLUTION OF THE CITY COUNCIL OF THE CITY OF CLASSIFICATION, COMPENSATION AND TERMS OF EMPLOYMENT OF INDIVIDUALLY REPRESENTED FOUNTAIN VALLEY RELATING TO THE BATTALION CHIEFS.",
        pageNumber: 49,
        children: [],
      },
      {
        title:
          "A RESOLUTION OF THE CITY COUNCIL OF THE CITY OF FOUNTAIN VALLEY RELATING TO THE CLASSIFICATION, COMPENSATION, AND TERMS AND CONDITIONS OF EMPLOYMENT OF ADMINISTRATIVE OFFICERS OF THE CITY, AND SUPERSEDING ALL PROVISIONS CONTAINED IN RESOLUTION NO. XXX WHICH PERTAIN TO ADMINISTRATIVE OFFICERS.",
        pageNumber: 105,
        children: [],
      },
      {
        title:
          "A RESOLUTION OF THE CITY COUNCIL OF THE CITY OF CLASSIFICATION, COMPENSATION AND TERMS OF EMPLOYMENT FOR THE FOUNTAIN VALLEY POLICE FOUNTAIN VALLEY RELATING TO THE OFFICERS' ASSOCIATION.",
        pageNumber: 143,
        children: [],
      },
    ]);
  });

  it("ends a title at a resolving clause, and cuts one no clause ends", () => {
    const resolving = "RESOLUTION NO. 2020-1\nA RESOLUTION OF THE CITY COUNCIL APPROVING A BUDGET\nNOW, THEREFORE, BE IT RESOLVED";
    const unended = `RESOLUTION NO.\nA RESOLUTION OF THE ${"WORD ".repeat(200)}`;
    const titles = resolutionOutline(new Map([[7, resolving], [8, unended]])).map((entry) => entry.title);
    expect(titles[0]).toBe("A RESOLUTION OF THE CITY COUNCIL APPROVING A BUDGET");
    expect(titles[1]).toHaveLength(600);
  });
});

describe("unbookmarkedOutline", () => {
  it("bookmarks the resolutions of a packet that binds no report, which reportOutline alone does not", () => {
    expect(unbookmarkedOutline(PACKET, new Set()).map((entry) => entry.pageNumber)).toEqual([5, 49, 105, 143]);
    expect(reportOutline(PACKET, new Set())).toEqual([]);
  });

  it("bookmarks only the reports of a packet that binds one", () => {
    const report = "COUNCIL ACTION REQUEST SUBJECT: Approval of the Police Officers' Association agreement BACKGROUND";
    expect(unbookmarkedOutline(new Map([...PACKET, [4, report]]), new Set()).map((entry) => entry.pageNumber)).toEqual([4]);
  });
});
