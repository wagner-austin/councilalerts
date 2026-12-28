import { LaserficheLayout } from "../../clients/laserfiche-portal/layout.js";
import { LoneMinutesReport } from "../../parsers/meeting/minutes-by-date.js";
import type { RegisteredBody } from "../types/body.js";
import {
  cityCouncilBody,
  destinyStructuralSource,
  dnnDigitalAssetsStructuralSource,
  escribeStructuralSource,
  granicusStructuralSource,
  laserfichePortalStructuralSource,
  revizeStructuralSource,
  wordpressYearPagesStructuralSource,
} from "../builders/index.js";

import { GranicusAgendaHost } from "../types/granicus-agenda-host.js";

import { GRANICUS_COUNCIL } from "./granicus-council.js";

export const OC_SINGLE_CITY_PLATFORM_COUNCILS = [
  cityCouncilBody({
    jurisdiction: "anaheim",
    cityName: "Anaheim",
    notes:
      "Anaheim City Council on Granicus (anaheim.granicus.com, view 2, 'City Council Videos'; the city's own agendas page offers only the current agenda PDF, and its Questys pages have no meeting index). The view lists 719 recordings from 2006: 513 named for the City Council, 51 Planning Commission meetings, and 155 council workshops, budget hearings, oath ceremonies and closed sessions whose names omit the council (the 2025-12-09 'WORKSHOP: Strategic Plan' agenda is headed 'City Council Workshop'). So the pattern drops only the Planning Commission. All 30 council meetings since 2025-09-01 carry an agenda, minutes and a video. Measured 2026-09-27.",
    meetingSource: granicusStructuralSource({
      ...GRANICUS_COUNCIL,
      jurisdiction: "anaheim",
      granicusSubdomain: "anaheim",
      viewId: 2,
      titlePattern: "^(?!planning commission)",
      agendaHost: GranicusAgendaHost.Questys,

      minutesApprovals: {
        minutesOtherBodyNames: [
          "Housing Authority", "Public Financing Authority", "Public Improvements Authority", "Successor Agency",
          "Public Utilities Board", "Library Board", "Advisory Board", "Commission",
        ],
        loneMinutesReport: LoneMinutesReport.Minutes,
      },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "yorba-linda",
    cityName: "Yorba Linda",
    notes:
      "Yorba Linda City Council on eScribe (pub-yorbalinda.escribemeetings.com; meeting types Council Meeting 438, Council Special Meeting 107, City Council Joint Meeting 7 and Council Adjourned Regular Meeting 2). 554 council meetings from 2007-12-18, 532 with an agenda (330 PDF, 341 HTML: the item layout from 2021-08-03 and the rich-text layout before it, both itemized) and 496 with minutes; an HTML-only agenda or minutes page is extracted as the document. Measured 2026-09-27 and 2026-10-08.",
    meetingSource: escribeStructuralSource({
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      pollIntervalMinutes: 240,
      jurisdiction: "yorba-linda",
      escribeTenant: "yorbalinda",
      escribeMeetingTypes: [
        "Council Meeting",
        "Council Special Meeting",
        "Council Adjourned Regular Meeting",
        "City Council Joint Meeting",
      ],

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "cypress",
    cityName: "Cypress",
    notes:
      "Cypress City Council on Destiny AgendaQuick (public.destinyhosted.com, agency 29773, meeting type CCREG, which the selector names 'City Council'). 318 meetings from 2016-09-26 (203 regular, 89 special, 9 notices of cancellation, and joint, workshop and closed-session meetings), 215 with a Swagit video. Each agenda page itemizes its sections and numbered items, each item's memo page names its attachments, and the packet PDF is the whole agenda; minutes arrive only as attachments of the item approving them. Measured 2026-09-27.",
    meetingSource: destinyStructuralSource({
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      pollIntervalMinutes: 240,
      jurisdiction: "cypress",
      destinyAgencyId: "29773",
      destinyMeetingType: "CCREG",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "stanton",
    cityName: "Stanton",
    notes:
      "Stanton City Council on Revize's agendas_minutes module (www.stantonca.gov/government/agendas___minutes/city_council.php). One page lists 183 meetings from 2020-06-23, every one with an agenda PDF and 173 with minutes; 137 have a detail page, whose Additional Documents add a YouTube recording (90), audio recordings (.mp3 75, .m4a 6) and PDFs (7). The files redirect to cms9files.revize.com and open to a plain request, and no page itemizes an agenda. Measured 2026-09-27.",
    meetingSource: revizeStructuralSource({
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      pollIntervalMinutes: 240,
      jurisdiction: "stanton",
      revizeListingUrl: "https://www.stantonca.gov/government/agendas___minutes/city_council.php",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "laguna-woods",
    cityName: "Laguna Woods",
    notes:
      "Laguna Woods City Council on one WordPress page per year (www.lagunawoods.gov, City Council Agendas & Minutes 2002 to 2026, City Council Agendas 1999 to 2001), read through the WordPress REST page listing (585 pages). 484 meetings from 1999-12-15: 2022 on in accordions with agenda, packet, minutes and a YouTube recording; 2011 to 2021 under bold or plain date headings; 1999 to 2010 on 340 child pages, 260 of which are the agenda or minutes text itself. 30 files the pages link under the retired lagunawoodscity.org /images/lagunawoodscity/ are served today under /documents/. Measured 2026-09-28.",
    meetingSource: wordpressYearPagesStructuralSource({
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      pollIntervalMinutes: 240,
      jurisdiction: "laguna-woods",
      baseUrl: "https://www.lagunawoods.gov",
      titlePattern: "^City Council Agendas(?: & Minutes)? (\\d{4})$",
      fileRootMoves: [
        { retired: "http://www.lagunawoodscity.org//images/lagunawoodscity/", current: "https://www.lagunawoods.gov/documents/" },
      ],

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "villa-park",
    cityName: "Villa Park",
    notes:
      "Villa Park City Council as files in its DNN site's Digital Assets module (villapark.org, Council Agenda and Minutes, with 2007 to 2017 on eleven archive pages beneath it): 2,896 files in 320 folders. 350 meetings from 2007-01-05, 327 with an agenda and 297 with minutes; 2018 on in year folders of Agendas and Minutes named by date, 2007 to 2017 in a folder per meeting holding its agenda and staff reports. 2017's archive holds minutes for none of its meetings and no agenda for eleven. Measured 2026-09-28.",
    meetingSource: dnnDigitalAssetsStructuralSource({
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      pollIntervalMinutes: 240,
      jurisdiction: "villa-park",
      pageUrl: "https://villapark.org/Council-and-Committees/Council-Agenda-and-Minutes",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "dana-point",
    cityName: "Dana Point",
    notes:
      "Dana Point City Council in a Laserfiche repository on portal.laserfiche.com (r-0ead2617): Agendas 2010 on (429), Meeting Minutes 1989 on (1,269) and Other Meeting Documents 2021 on (188), each named for its meeting date, and Agenda Reports, a folder per meeting holding its numbered staff reports (751 folders, 7,659 reports, 1989 on). 984 meetings from 1989-01-01, 308 with an agenda and 948 with minutes. 1,627 of the 1,886 agendas, minutes and other documents are scans, which doc-extract-api has the portal render as PDFs. Measured 2026-09-28. Fourteen council meetings since 2020 have no agenda in the repository: the Agendas folders' 430 documents name none of 2021-03-02, 2021-04-06, 2021-06-23, 2021-07-20, 2022-08-01, 2022-11-08, 2022-11-16, 2023-01-30, 2023-03-23, 2023-04-11, 2023-09-19, 2023-10-03, 2024-02-06 or 2024-04-02; each is known by its minutes or agenda reports, and 2022-08-01, 2023-03-23 and 2024-04-02 by an Other Meeting Document alone. The city's OpenCities site (www.danapoint.org, behind Akamai, which serves a browser's four headers) posts a page per council meeting from 2023 under Minutes-and-Agenda/<year>/<Month-D-YYYY>, and those pages carry the agendas and minutes of 2023-01-30, 2023-04-11, 2023-09-19, 2023-10-03 and 2024-02-06 and the cancellation notice of 2024-04-02 (measured 2026-10-16); the parser reads a meeting's page when the repository files no agenda for it. The 2021 and 2022 dates have no page there. The Minutes folder files no record for seven held meetings since 2020: the minutes of 2023-05-30, 2023-12-05 and 2025-04-15 are reports of the meetings that approved them ('CC Minutes 12-05-2023' on 2024-01-16), which the approvals join links; those of 2020-04-21 are 2020-05-05's report '04-21-20 Regular', whose title names no minutes; those of 2020-02-18 and 2021-11-02 are records filed as 'Meeting Minutes - 3/3/2020' and 'Meeting Minutes - 11/16/2021', items 2 of those days' packets, each stamped '03/03/20 Page 1 Item #2' on its first page; and 2021-06-23's redistricting workshop has none anywhere. The council's agendas carry its commissions' and committees' minutes too, named PC, Planning Commission, YB, Youth Board, FRC, Financial Review Committee, AC, A&C, Arts, TIS, Traffic Improvement Subcommittee and OWQS. The two lone staff reports on its minutes items (2024-02-06's, linked from the city's site) were never extracted, so nothing measured says a lone report holds minutes.",
    meetingSource: laserfichePortalStructuralSource({
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      pollIntervalMinutes: 240,
      jurisdiction: "dana-point",
      baseUrl: "https://portal.laserfiche.com/Portal",
      repo: "r-0ead2617",
      layout: LaserficheLayout.DatedDocuments,
      documentFolderIds: [582458, 586280, 594383],
      reportFolderId: 582461,
      agendaHost: {
        baseUrl: "https://www.danapoint.org",
        meetingsPath: "/City-Government/City-Council/Meetings-Agendas-Minutes/Minutes-and-Agenda",
      },
      minutesApprovals: {
        minutesOtherBodyNames: [
          "PC",
          "Planning Commission",
          "YB",
          "Youth Board",
          "FRC",
          "Financial Review Committee",
          "AC",
          "A&C",
          "Arts",
          "TIS",
          "Traffic Improvement Subcommittee",
          "OWQS",
        ],
        loneMinutesReport: LoneMinutesReport.CoverMemo,
      },
    }),
  }),
] as const satisfies readonly RegisteredBody[];
