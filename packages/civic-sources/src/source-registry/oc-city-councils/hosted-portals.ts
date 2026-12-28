import { LaserficheLayout } from "../../clients/laserfiche-portal/layout.js";
import { LoneMinutesReport } from "../../parsers/meeting/minutes-by-date.js";
import { PlatformKeyType, SourceType } from "@councilalerts/shared";
import type { RegisteredBody } from "../types/body.js";
import { CALIFORNIA_PUBLIC_POOL_TENANT_ID } from "../types/structural-parsers.js";
import {
  agendaLinkStructuralSource,
  cityCouncilBody,
  civicclerkStructuralSource,
  civicplusAgendaCenterSource,
  civicplusArchiveCenterSource,
  destinyStructuralSource,
  granicusStructuralSource,
  laserfichePortalStructuralSource,
  primegovStructuralSource,
  transcriptionActions,
} from "../builders/index.js";
import { GRANICUS_COUNCIL } from "./granicus-council.js";

const AGENDACENTER_COUNCIL = {
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

const PRIMEGOV_COUNCIL = {
  primegovCommitteeId: 1,
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

const CIVICCLERK_COUNCIL = {
  civicclerkCategoryId: 26,
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

const AGENDALINK_COUNCIL = {
  firstYear: 2023,
  boardPrefixes: ["City Council"],
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

export const OC_HOSTED_PORTAL_COUNCILS = [
  cityCouncilBody({
    jurisdiction: "fountain-valley",
    cityName: "Fountain Valley",
    notes:
      "Fountain Valley City Council on CivicClerk (fountainvalleyca.api.civicclerk.com, event category 26 'City Council'). 417 council events from 2013-01-15, publishing 411 agenda files and 178 minutes files. The 2026-09-15 meeting carries a 34-node item tree; the 2016-03-15 one carries none, only its files. Measured 2026-09-27.",
    meetingSource: civicclerkStructuralSource({
      ...CIVICCLERK_COUNCIL,
      jurisdiction: "fountain-valley",
      civicclerkTenant: "fountainvalleyca",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
    specialMinutesOnlyWhenReceived: {
      evidence:
        "Read on production 2026-10-18: of the council's 161 minutes items since 2020, the 15 naming a special meeting each receive and file one (2025-07-15's \"Receive and File the Draft Minutes of the June 23, 2025 Special City Council Meeting\"), and the 11 specials since 2020 with minutes are each one of those. Its 33 specials and study sessions past the minutes lag with none (2026-03-17's committee interviews a second meeting on a regular meeting's day) are strategic planning sessions (\"Strategic Planning Session by facilitator\"), interviews (\"For the purpose of conducting Committee/Commission interviews\", \"Interviews for City Manager\"), tours (\"Tour of Huntington Beach Navigation Center\"), town halls, a study session, a 2025-05-13 conference with legal counsel and a 2026-06-30 procurement discussion; no minutes item names their dates, and their CivicClerk events publish only the agenda (events 2853, 2915, 2980 and 2506 read that day, one Agenda file each); the city's Archive Center (fountainvalley.gov/Archive.aspx) holds no council minutes.",
    },

    documentSources: [
      {
        tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
        watcherName: "fountain-valley-council-youtube",
        sourceType: SourceType.YoutubeChannel,
        sourceConfig: {
          channelId: "UCXhvZ5hWdXaWfrXAhh9x5ZQ",
          titlePattern: "(?:(?:city\\s+)?coun?cil\\b(?!.*candidates\\s+forum)|fountain\\s+valley\\s+study\\s+session\\b)",
        },
        pollIntervalMinutes: 360,
        actions: transcriptionActions("fountain-valley", "council"),
      },
    ],
  }),
  cityCouncilBody({
    jurisdiction: "la-palma",
    cityName: "La Palma",
    notes:
      "La Palma City Council on CivicClerk (lapalmaca.api.civicclerk.com, event category 26 'City Council'). 70 council events from 2022-01-18, publishing 66 agenda files and 66 minutes files. Measured 2026-09-27. Before CivicClerk the council's record is the city's CivicPlus Archive Center (lapalmaca.gov/Archive.aspx): 2020 and 2021 agendas in modules 165 and 168 (23 and 14 documents, four of them cancellation notices) and minutes in 163 and 170 (17 and 13). Measured 2026-10-12.",
    meetingSource: civicclerkStructuralSource({
      ...CIVICCLERK_COUNCIL,
      jurisdiction: "la-palma",
      civicclerkTenant: "lapalmaca",

      minutesApprovals: { minutesOtherBodyNames: ["Successor Agency"], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),

    additionalMeetingSources: [
      civicplusArchiveCenterSource({
        ...AGENDACENTER_COUNCIL,
        jurisdiction: "la-palma",
        siteBaseUrl: "https://www.lapalmaca.gov",
        agendaModuleIds: [165, 168],
        minutesModuleIds: [163, 170],
      }),
    ],
    minutesSource: {
      watcherName: "la-palma-council-civicclerk",
      keyType: PlatformKeyType.CivicClerkEventId,
      evidence:
        "Both sources post the city's own minutes: CivicClerk's published minutes file on 66 of its 70 council meetings (2022-01-18 on), the Archive Center's ViewFile on 31 of its 37 (2020-01-07 to 2021-12-07), so CivicClerk, which holds the council's minuted meetings, owns them; no meeting carried both keys.",
    },
  }),
  cityCouncilBody({
    jurisdiction: "laguna-hills",
    cityName: "Laguna Hills",
    notes:
      "Laguna Hills City Council on CivicClerk (lagunahillsca.api.civicclerk.com, event category 26 'City Council / Planning Agency', the council sitting also as the planning agency). 488 council events from 2009-01-13, publishing 462 minutes files and 330 agenda files. Measured 2026-09-27.",
    meetingSource: civicclerkStructuralSource({
      ...CIVICCLERK_COUNCIL,
      jurisdiction: "laguna-hills",
      civicclerkTenant: "lagunahillsca",

      minutesApprovals: { minutesOtherBodyNames: ["Planning Agency"], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "los-alamitos",
    cityName: "Los Alamitos",
    notes:
      "Los Alamitos City Council on CivicClerk (losalamitosca.api.civicclerk.com, event category 26 'City Council'). 130 council events from 2020-01-14, publishing 125 agenda files and 114 minutes files. Measured 2026-09-27. The city's CivicPlus AgendaCenter (www.cityoflosalamitos.org, category 5) posts 64 council agendas from 2020-01-14 to 2022-08-15, among them those of the three events of 2022 that publish no file, 2022-05-16, 2022-06-13 and 2022-07-13. Measured 2026-10-16.",
    meetingSource: civicclerkStructuralSource({
      ...CIVICCLERK_COUNCIL,
      jurisdiction: "los-alamitos",
      civicclerkTenant: "losalamitosca",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },

      agendaHost: { baseUrl: "https://www.cityoflosalamitos.org", categoryId: 5 },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "laguna-beach",
    cityName: "Laguna Beach",
    notes:
      "Laguna Beach City Council on PrimeGov (lagunabeachcity.primegov.com, committee 1). 58 council meetings from 2025-08-12, when the city's PrimeGov archive begins, 46 with an HTML agenda and 34 with minutes. Measured 2026-09-27. Before 2025-08-12 the council's record is Granicus view 3 (lagunabeachcity.granicus.com), whose rows name each agenda, recap and minutes in a drop-down: 196 council meetings from 2020-01-01 through 2025-08-11 (30, 31, 26, 39, 39 and 31 by year), 195 with an agenda, 149 with minutes and every one with a recording. Measured 2026-10-12.",
    meetingSource: primegovStructuralSource({
      ...PRIMEGOV_COUNCIL,
      jurisdiction: "laguna-beach",
      primegovTenant: "lagunabeachcity",

      minutesOtherBodyNames: [],
      loneMinutesReport: LoneMinutesReport.CoverMemo,
    }),

    additionalMeetingSources: [
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        jurisdiction: "laguna-beach",
        granicusSubdomain: "lagunabeachcity",
        viewId: 3,
        titlePattern:
          "^(?:(?=.*city council)|(?!.*(?:committee|commission|board|administrative|edpc|town hall|listening session|state of the city)))",
        lastMeetingDate: "2025-08-11",

        minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes },
        parserMinutesJoin: true,
      }),
    ],
    minutesSource: {
      watcherName: "laguna-beach-council-granicus",
      keyType: PlatformKeyType.GranicusClipId,
      evidence:
        "Both sources post the city's own minutes: the Granicus view's MinutesViewer on 149 council meetings and MetaViewer on 12 (2020-01-07 to 2025-07-22), PrimeGov's CompiledDocument on 38 and an attachment-history file on 7 (2025-08-12 on), so Granicus, which holds the council's minuted meetings, owns them; no meeting carried both keys.",
    },
    closedSessionMinutesWithheld: {
      evidence:
        "The council's 2024-06-25 consent item 7 (vault 5380f6df, the agenda report and its resolution, p.4) adopts procedures under which \"Minutes of closed session meetings of the City Council are confidential and exempt from disclosure as a public record.\" Read on production 2026-10-13: of the council's 28 closed sessions from 2020 to 2026-06-11 past the minutes lag, the 25 held as a closed session alone have no minutes, and none of its 137 minutes approvals since 2020 names any of their dates; of the 3 with minutes, 2023-09-05 and 2024-11-20 also held an open session and 2024-06-25 is a regular meeting its name typed a closed session (\"5:00 Regular City Council Meeting (no Closed Session)\").",
    },
  }),
  cityCouncilBody({
    jurisdiction: "lake-forest",
    cityName: "Lake Forest",
    notes:
      "Lake Forest City Council on PrimeGov (lakeforest.primegov.com, committee 1). 470 council meetings from 2009-01-06, 462 with an HTML agenda and 161 with minutes. Measured 2026-09-27.",
    meetingSource: primegovStructuralSource({
      ...PRIMEGOV_COUNCIL,
      jurisdiction: "lake-forest",
      primegovTenant: "lakeforest",

      minutesOtherBodyNames: [],
      loneMinutesReport: LoneMinutesReport.Minutes,
    }),
  }),
  cityCouncilBody({
    jurisdiction: "santa-ana",
    cityName: "Santa Ana",
    notes:
      "Santa Ana City Council on PrimeGov (santa-ana.primegov.com, committee 1; the Spanish-language edition of the regular meeting is committee 17 and is not onboarded). 404 council meetings from 2013-09-16, 401 with an HTML agenda and 291 with council minutes. Measured 2026-09-27.",
    meetingSource: primegovStructuralSource({
      ...PRIMEGOV_COUNCIL,
      jurisdiction: "santa-ana",
      primegovTenant: "santa-ana",

      minutesOtherBodyNames: ["Housing", "Successor Agency", "HA", "SA"],
      loneMinutesReport: LoneMinutesReport.Minutes,
    }),
  }),
  cityCouncilBody({
    jurisdiction: "seal-beach",
    cityName: "Seal Beach",
    notes:
      "Seal Beach City Council on PrimeGov (sealbeach.primegov.com, committee 1). 535 council meetings from 2011-11-14, 295 with an HTML agenda (closed sessions and notices publish a PDF only) and 333 with minutes. Measured 2026-09-27.",
    meetingSource: primegovStructuralSource({
      ...PRIMEGOV_COUNCIL,
      jurisdiction: "seal-beach",
      primegovTenant: "sealbeach",

      minutesOtherBodyNames: ["Successor Agency"],
      loneMinutesReport: LoneMinutesReport.CoverMemo,
    }),
  }),
  cityCouncilBody({
    jurisdiction: "la-habra",
    cityName: "La Habra",
    notes:
      "La Habra City Council on CivicPlus AgendaCenter (www.lahabraca.gov/AgendaCenter, category 2) and on Destiny AgendaQuick (public.destinyhosted.com, agency 52422, meeting type CC, which the selector names 'City Council'). AgendaCenter: 335 council meetings from 2014-01-06, 324 with minutes; agendas and minutes are PDFs, with no per-item structure, and the AgendaCenter header sends readers to the Council Meeting Video/Packets Center (www.lahabraca.gov/916/Council-Meeting-VideoPackets), whose 'Agendas & Staff Reports' link is the Destiny site. Measured 2026-09-27 and 2026-10-10. Destiny: the year selector offers 2020 to 2026, the first month listed is 2020-07 (one meeting; 2020-08 two, 2020-10 four) and 2021 lists 23 council entries; each agenda page itemizes its sections and items with a memo page per item that names the item's files under /lahabdocs/ (the 2022-03-21 agenda, seq 314, has 37 item links and 19 memos), the memo print page is the staff report, no agenda posts a packet PDF, and the CC list carries the council's own notices of cancellation beside a Housing Authority notice (2026-09-21). Measured 2026-10-10. AgendaCenter keeps the agendas before 2020-07 and every minutes file; Destiny carries the items and their staff reports.",
    meetingSource: civicplusAgendaCenterSource({
      ...AGENDACENTER_COUNCIL,
      jurisdiction: "la-habra",
      siteBaseUrl: "https://www.lahabraca.gov",
      agendaCenterCategoryId: 2,

      itemsDeferTo: PlatformKeyType.DestinyAgendaSeq,
    }),
    additionalMeetingSources: [
      destinyStructuralSource({
        ...AGENDACENTER_COUNCIL,
        jurisdiction: "la-habra",
        destinyAgencyId: "52422",
        destinyMeetingType: "CC",

        agendaDocType: "attachment",

        minutesApprovals: {
          minutesOtherBodyNames: ["Utility Authority", "Civic Improvement Authority", "Housing Authority", "Successor Agency", "Commission"],
          loneMinutesReport: LoneMinutesReport.CoverMemo,
        },
      }),
    ],
    minutesSource: {
      watcherName: "la-habra-council-civicplus",
      keyType: PlatformKeyType.CivicplusMeetingId,
      evidence:
        "AgendaCenter keeps every meeting's minutes file, as the notes above say; Destiny's copy is the file a later meeting's approval item names. Both verify, so until 2026-11-17 the meeting's minutes followed whichever source polled last (after the Destiny poll of 2026-11-15T11:49Z, 45 of 67 meetings held Destiny's copy again).",
    },
  }),
  cityCouncilBody({
    jurisdiction: "laguna-niguel",
    cityName: "Laguna Niguel",
    notes:
      "Laguna Niguel City Council on CivicPlus AgendaCenter (www.cityoflagunaniguel.org/AgendaCenter, category 9). 263 council meetings from 2018-07-17, 44 with minutes there, none after May 2020; agendas (with staff reports) and minutes are PDFs, with no per-item structure. Measured 2026-09-27. Since June 2020 the city posts council minutes only on its Laserfiche public portal (portal.laserfiche.com, repository r-7144d39a, City Clerk Documents > Minutes > 2020-2029, folder 2468842, one folder a year: 170 minutes PDFs for 2020 to 2026 covering 166 dates, named three ways for their meeting date; linked from the City Hall page as City Council Minutes), which the source declares as its minutes host. Measured 2026-10-09.",
    meetingSource: civicplusAgendaCenterSource({
      ...AGENDACENTER_COUNCIL,
      jurisdiction: "laguna-niguel",
      siteBaseUrl: "https://www.cityoflagunaniguel.org",
      agendaCenterCategoryId: 9,
      minutesHost: {
        baseUrl: "https://portal.laserfiche.com/Portal",
        repo: "r-7144d39a",
        documentFolderIds: [2468842],
      },

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "brea",
    cityName: "Brea",
    notes:
      "Brea City Council on AgendaLink (horizon.agendalink.app/engage-v2/breaca, client breaca; boards 'City Council Regular Meeting' and 'City Council Special Meeting'). 79 council meetings from 2023, 19 of them canceled; 60 with an agenda PDF read into its printed items and 58 with a packet. Only 3 post a minutes PDF: Brea publishes minutes as data (/api/engage/minutes/<id>), which the parser reads once a meeting's publishStatus is 'minutes' and renders as the meeting's minutes document (55 of 80 council meetings minuted that way on 2026-10-08, the 3 with a PDF keeping the PDF). The API allows 30 requests a minute. Measured 2026-09-28.",
    meetingSource: agendaLinkStructuralSource({
      ...AGENDALINK_COUNCIL,
      jurisdiction: "brea",
      client: "breaca",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),

    additionalMeetingSources: [
      laserfichePortalStructuralSource({
        body: AGENDALINK_COUNCIL.body,
        bodyName: AGENDALINK_COUNCIL.bodyName,
        bodyType: AGENDALINK_COUNCIL.bodyType,
        pollIntervalMinutes: AGENDALINK_COUNCIL.pollIntervalMinutes,
        jurisdiction: "brea",
        baseUrl: "https://portal.laserfiche.com/Portal",
        repo: "r-7237a073",
        layout: LaserficheLayout.DatedDocuments,
        documentFolderIds: [128790, 129409],
        reportFolderId: 128973,
        lastMeetingDate: "2023-10-22",
      }),
    ],
    minutesSource: {
      watcherName: "brea-council-laserfiche-portal",
      keyType: PlatformKeyType.LaserfichePortalMeeting,
      evidence:
        "The city's Laserfiche repository files its posted minutes on 91 of its 113 council meetings (2020-01-17 to 2023-10-17), where AgendaLink posts a minutes PDF for 3 of its 84 and otherwise publishes minutes as data the parser renders; no meeting carried both keys.",
    },
  }),
  cityCouncilBody({
    jurisdiction: "buena-park",
    cityName: "Buena Park",
    notes:
      "Buena Park City Council on AgendaLink (horizon.agendalink.app/engage-v2/buenaparkca, client buenaparkca; five boards named 'City Council ...', regular, special, reorganization and strategic-planning workshop). 146 council meetings from 2023, 6 of them unpublished drafts and 4 canceled; 137 with an agenda PDF read into its printed items, 136 with a packet and 123 with a minutes PDF. The API allows 30 requests a minute. Measured 2026-09-28. AgendaLink's first council meeting is 2023-09-12; the meetings before it are in the city's Laserfiche Cloud repository (portal.laserfiche.com, repository r-79e623a9): City Clerk > City Council holds 5-Agendas (folder 71), 4-Agenda Reports (9) and 1-Minutes 2013-Present (134912), each a folder per year, the agendas and minutes named by date, record and sitting ('2020-01-14 CC A 5PM', '2020-01-14 CC M 330PM') and the reports a folder per sitting ('2020-01-14 CC AR's 5PM'); 2020 holds 59 agendas, 49 report folders and 54 minutes. Walked 2026-10-14. The city's old Laserfiche WebLink (weblink.buenapark.com) times out, and its Revize document center's agenda files answer 404.",
    meetingSource: agendaLinkStructuralSource({
      ...AGENDALINK_COUNCIL,
      jurisdiction: "buena-park",
      client: "buenaparkca",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),

    additionalMeetingSources: [
      laserfichePortalStructuralSource({
        body: AGENDALINK_COUNCIL.body,
        bodyName: AGENDALINK_COUNCIL.bodyName,
        bodyType: AGENDALINK_COUNCIL.bodyType,
        pollIntervalMinutes: AGENDALINK_COUNCIL.pollIntervalMinutes,
        jurisdiction: "buena-park",
        baseUrl: "https://portal.laserfiche.com/Portal",
        repo: "r-79e623a9",
        layout: LaserficheLayout.DatedDocuments,
        documentFolderIds: [162051, 169252, 179086, 194153, 159302, 167608, 179460, 194772],
        reportFolderId: 9,
        lastMeetingDate: "2023-09-11",
      }),
    ],
    minutesSource: {
      watcherName: "buena-park-council-laserfiche-portal",
      keyType: PlatformKeyType.LaserfichePortalMeeting,
      evidence:
        "Both sources post the city's own minutes: its Laserfiche records repository on 190 of its 199 council meetings (2020-01-14 to 2023-08-21), AgendaLink's minutes PDF on 127 of its 147 (2023-10-24 on), so the records repository, which holds the council's minuted meetings, owns them; no meeting carried both keys.",
    },
  }),
] as const satisfies readonly RegisteredBody[];
