import { LaserficheLayout } from "../../clients/laserfiche-portal/layout.js";
import { LoneMinutesReport } from "../../parsers/meeting/minutes-by-date.js";
import { PlatformKeyType, SourceType } from "@councilalerts/shared";
import { CALIFORNIA_PUBLIC_POOL_TENANT_ID } from "../types/structural-parsers.js";
import type { RegisteredBody } from "../types/body.js";
import {
  cityCouncilBody,
  civicplusAgendaCenterSource,
  govAccessArchiveSource,
  granicusStructuralSource,
  laserfichePortalStructuralSource,
  legistarStructuralSource,
  transcriptionActions,
} from "../builders/index.js";

import { GRANICUS_COUNCIL } from "./granicus-council.js";

const LEGISTAR_COUNCIL = {
  legistarBodyIds: [138],
  body: "council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

export const OC_LEGISTAR_COUNCILS = [
  cityCouncilBody({
    jurisdiction: "costa-mesa",
    cityName: "Costa Mesa",
    notes:
      "Costa Mesa City Council on Legistar (webapi.legistar.com/v1/costamesa/, BodyId 138, 'REGULAR CITY COUNCIL AND HOUSING AUTHORITY'). 19 council events from 2026-06-01 on, 15 with an agenda file, verified 2026-09-25. Legistar's first council meeting is 2021-09-07; before it the council's record is the city's govAccess archive year pages (costamesaca.gov, Akamai-fronted): 2020's table of 54 meetings and 2021's of 34 (01-12 to 08-24), each row an agenda, notice, action report, minutes and a Granicus view 10 clip. Measured 2026-10-12.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,
      jurisdiction: "costa-mesa",
      legistarClient: "costamesa",
      bodyName: "City Council",

      minutesMatterTitlePattern: "^ *MINUTES *$",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes },
    }),

    additionalMeetingSources: [
      govAccessArchiveSource({
        body: LEGISTAR_COUNCIL.body,
        bodyType: LEGISTAR_COUNCIL.bodyType,
        pollIntervalMinutes: LEGISTAR_COUNCIL.pollIntervalMinutes,
        jurisdiction: "costa-mesa",
        siteBaseUrl: "https://www.costamesaca.gov",
        yearPagePaths: [
          "/government/mayor-city-council/archived-agendas-videos-and-minutes/2020-agendas-videos-minutes",
          "/government/mayor-city-council/archived-agendas-videos-and-minutes/2021-agendas-videos-minutes",
        ],
        granicusSubdomain: "costamesa",

        viewId: 10,
        titlePattern: "city council",
        bodyName: "City Council",
      }),
    ],
    minutesSource: {
      watcherName: "costa-mesa-council-granicus",
      keyType: PlatformKeyType.GovaccessDocumentId,
      evidence:
        "The govAccess archive links the city's own posted minutes file (costamesaca.gov/home/showpublisheddocument) on 77 of its 88 council meetings (2020-01-09 to 2021-08-24), where Legistar's minutes link is a later meeting's approval attachment on 154 of its 202 and an EventMinutesFile on 6; no meeting carried both keys.",
    },
  }),
  cityCouncilBody({
    jurisdiction: "fullerton",
    cityName: "Fullerton",
    notes:
      "Fullerton City Council on Legistar (webapi.legistar.com/v1/fullerton/, BodyId 138, 'City Council - Successor Agency - Housing Authority'). 12 council events from 2026-06-01 on, 7 with an agenda file, verified 2026-09-25.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,
      jurisdiction: "fullerton",
      legistarClient: "fullerton",
      bodyName: "City Council",

      minutesMatterTitlePattern: "MEETING MINUTES *$",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),

    additionalMeetingSources: [
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        titlePattern: "^(?!.*candidate forum).*city council",
        jurisdiction: "fullerton",
        granicusSubdomain: "fullerton",
        viewId: 2,
        itemsDeferTo: PlatformKeyType.LegistarEventId,

        legistarRecordings: { legistarClient: "fullerton", legistarBodyIds: LEGISTAR_COUNCIL.legistarBodyIds },

        agendaDocType: "attachment",
      }),
    ],
    minutesSource: {
      watcherName: "fullerton-council-legistar",
      keyType: PlatformKeyType.LegistarEventId,
      evidence:
        "Legistar holds the council's minutes on 172 of its 187 meetings since 2020 (2020-01-07 to 2026-11-17), 170 as a later meeting's approval attachment and 2 as an EventMinutesFile, where the Granicus view 2 links minutes on none of its 179 council rows since 2020, read by the walker on 2026-11-25.",
    },
  }),
  cityCouncilBody({
    jurisdiction: "huntington-beach",
    cityName: "Huntington Beach",
    notes:
      "Huntington Beach City Council on Legistar (webapi.legistar.com/v1/huntingtonbeach/, BodyId 138, 'City Council/Public Financing Authority', and BodyId 231, 'NA- City Council', which holds the 2021-03-29 special meeting). 9 council events from 2026-06-01 on, all with an agenda file, verified 2026-09-25.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,

      legistarBodyIds: [138, 231],
      jurisdiction: "huntington-beach",
      legistarClient: "huntingtonbeach",
      bodyName: "City Council",

      minutesMatterTitlePattern: "^ *Approved? and Adopt(ed)? Minutes *$",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),

    additionalMeetingSources: [
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        jurisdiction: "huntington-beach",
        granicusSubdomain: "huntingtonbeach",
        viewId: 13,
        titlePattern: "city council|^cc[ /]",
        itemsDeferTo: PlatformKeyType.LegistarEventId,

        legistarRecordings: { legistarClient: "huntingtonbeach", legistarBodyIds: [138, 231] },

        agendaDocType: "attachment",
      }),
    ],
    minutesSource: {
      watcherName: "huntington-beach-council-legistar",
      keyType: PlatformKeyType.LegistarEventId,
      evidence:
        "Legistar holds the council's minutes on 192 of its 216 meetings since 2020 (2020-01-21 to 2026-10-30), 164 as a later meeting's approval attachment and 28 as an EventMinutesFile, where the Granicus view 13 links minutes on none of its council rows since 2020, read by the walker on 2026-11-25.",
    },
  }),
  cityCouncilBody({
    jurisdiction: "newport-beach",
    cityName: "Newport Beach",
    notes:
      "Newport Beach City Council on Legistar (webapi.legistar.com/v1/newportbeach/, BodyId 138, 'City Council') and in the city's Laserfiche WebLink 11 archive (ecms.newportbeachca.gov/WEB, repository CNB, Council Meetings 8604). Legistar held 11 council meetings for 2020 to 2024 and 46 for 2025 and 2026 on production, measured 2026-10-12. The archive holds a folder per meeting, 191 from 2020 to 2026 (36, 28, 26, 25, 25, 28, 23 by year), each with an Agenda Packet of its agenda and item records (4,969 scans) and, for 187, an Approved Minutes folder (188 scans), measured 2026-10-12. The archive is the record Legistar lacks before 2025.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,
      jurisdiction: "newport-beach",
      legistarClient: "newportbeach",
      bodyName: "City Council",

      minutesMatterTitlePattern: "^ *(Minutes (for|of) |Approval of Minutes)",

      minutesApprovals: { minutesOtherBodyNames: ["Public Facilities Corporation"], loneMinutesReport: LoneMinutesReport.CoverMemo },

      agendaDocType: "attachment",
    }),
    minutesSource: {
      watcherName: "newport-beach-council-laserfiche-portal",
      keyType: PlatformKeyType.LaserficheMeetingFolder,
      evidence:
        "A meeting the Laserfiche archive files keeps its Approved Minutes: Legistar's EventMinutesFile or approval attachment is the same minutes, both verify, and until 2026-11-17 each source's poll took the meetings back (after the Legistar poll of 2026-11-15T11:49Z all 34 two-source meetings held Legistar's attachment).",
    },
    additionalMeetingSources: [
      laserfichePortalStructuralSource({
        body: LEGISTAR_COUNCIL.body,
        bodyType: LEGISTAR_COUNCIL.bodyType,
        pollIntervalMinutes: LEGISTAR_COUNCIL.pollIntervalMinutes,
        bodyName: "City Council",
        jurisdiction: "newport-beach",
        baseUrl: "https://ecms.newportbeachca.gov/WEB",
        repo: "CNB",
        layout: LaserficheLayout.MeetingFolders,
        meetingsFolderId: 8604,

        itemsDeferTo: PlatformKeyType.LegistarEventId,
      }),
    ],
  }),
  cityCouncilBody({

    jurisdiction: "city-of-orange",
    cityName: "Orange",
    notes:
      "City of Orange City Council on Legistar (webapi.legistar.com/v1/cityoforange/, BodyId 138, 'Orange City Council'). 11 council events from 2026-06-01 on, 10 with an agenda file and 9 with a minutes file, verified 2026-09-25. Its first council event is 2020-08-11; before that the council's record is Granicus view 2 on cityoforange.granicus.com, whose 13 City Council Meeting rows from 2020-01-14 through 2020-07-28 each carry an agenda page and a recording, measured 2026-10-12.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,
      jurisdiction: "city-of-orange",
      legistarClient: "cityoforange",
      bodyName: "City Council",

      minutesMatterTitlePattern:
        "^ *Approval of (meeting )?minutes of the (City of Orange )?City Council",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),

    additionalMeetingSources: [
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        jurisdiction: "city-of-orange",
        granicusSubdomain: "cityoforange",
        viewId: 2,
        lastMeetingDate: "2020-07-28",

        minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes },
        parserMinutesJoin: true,

        minutesHost: {
          baseUrl: "https://citydocs.cityoforange.org/WebLink",
          repo: "CityofOrange",
          documentFolderIds: [243993227],
        },
      }),
    ],
    minutesSource: {
      watcherName: "city-of-orange-council-legistar",
      keyType: PlatformKeyType.LegistarEventId,
      evidence:
        "Both sources post the city's own minutes: Legistar's EventMinutesFile on 169 of its 171 council meetings (2020-08-11 to 2026-10-27), the Granicus view's citydocs.cityoforange.org WebLink file on its 13 (2020-01-14 to 2020-07-28), so Legistar, which holds the council's minuted meetings, owns them; no meeting carried both keys.",
    },
  }),
  cityCouncilBody({
    jurisdiction: "san-clemente",
    cityName: "San Clemente",
    notes:
      "San Clemente City Council on Legistar (webapi.legistar.com/v1/san-clemente/, BodyId 138, 'City Council'). 7 council events from 2026-06-01 on, 6 with an agenda file, verified 2026-09-25. Its first council event is 2022-09-06; before that the council's record is AgendaCenter category 13 on sanclemente.gov, 91 meetings from 2020-01-01 through 2022-09-05, measured 2026-10-12.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,
      jurisdiction: "san-clemente",
      legistarClient: "san-clemente",
      bodyName: "City Council",

      minutesMatterTitlePattern: "^ *APPROV(E|AL OF) .*(COUNCIL.*MINUTES|MINUTES.*COUNCIL)",

      agendaHost: { baseUrl: "https://www.sanclemente.gov", categoryId: 13 },

      minutesApprovals: {
        minutesOtherBodyNames: ["Commission", "Committee", "Subcommittee", "Zoning Administrator"],
        loneMinutesReport: LoneMinutesReport.CoverMemo,
      },
    }),

    additionalMeetingSources: [
      civicplusAgendaCenterSource({
        body: "council",
        bodyName: "City Council",
        bodyType: "council",
        pollIntervalMinutes: 240,
        jurisdiction: "san-clemente",
        siteBaseUrl: "https://www.sanclemente.gov",
        agendaCenterCategoryId: 13,
        lastMeetingDate: "2022-09-05",
      }),
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        jurisdiction: "san-clemente",
        granicusSubdomain: "san-clemente",
        viewId: 1,
        itemsDeferTo: PlatformKeyType.LegistarEventId,

        legistarRecordings: { legistarClient: "san-clemente", legistarBodyIds: LEGISTAR_COUNCIL.legistarBodyIds },

        agendaDocType: "attachment",
      }),
    ],
    minutesSource: {
      watcherName: "san-clemente-council-civicplus",
      keyType: PlatformKeyType.CivicplusMeetingId,
      evidence:
        "AgendaCenter category 13 links the city's own posted minutes file (sanclemente.gov/AgendaCenter/ViewFile) on 89 of its 91 council meetings (2020-01-08 to 2022-08-30), where Legistar's minutes link is a later meeting's approval attachment on 87 of its 102 and its meeting minutes file on 9; no meeting carried both keys.",
    },

    documentSources: [
      {
        tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
        watcherName: "san-clemente-council-youtube",
        sourceType: SourceType.YoutubeChannel,
        sourceConfig: { channelId: "UCMJuEbFMmHeG8RBe-m6s7JQ", titlePattern: "city council" },
        pollIntervalMinutes: 360,

        actions: transcriptionActions("san-clemente", "council"),
      },
    ],
  }),
  cityCouncilBody({
    jurisdiction: "westminster",
    cityName: "Westminster",
    notes:
      "Westminster City Council on Legistar (webapi.legistar.com/v1/westminsterca/, BodyId 138, 'City Council') and on Granicus (westminsterca.granicus.com, view 2, the council's own view). Legistar holds 101 council meetings from 2021 (1), 2023 (8), 2024 (31), 2025 (34) and 2026 (27), read from the InSite detail pages, measured on production 2026-10-08. The Granicus view lists 459 meetings from 2009, every name a City Council meeting; 222 of them since 2020-01-01, each with an agenda page and a video and 208 with minutes, measured 2026-10-08. The view is the archive Legistar lacks and the recordings it transcribes.",
    meetingSource: legistarStructuralSource({
      ...LEGISTAR_COUNCIL,
      jurisdiction: "westminster",
      legistarClient: "westminsterca",
      bodyName: "City Council",

      minutesMatterTitlePattern: "^ *Minutes of the City Council",

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },

      agendaDocType: "attachment",
    }),
    additionalMeetingSources: [
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        jurisdiction: "westminster",
        granicusSubdomain: "westminsterca",
        viewId: 2,

        itemsDeferTo: PlatformKeyType.LegistarEventId,
      }),
    ],
    minutesSource: {
      watcherName: "westminster-council-granicus",
      keyType: PlatformKeyType.GranicusClipId,
      evidence:
        "The Granicus view links the city's own posted MinutesViewer minutes, on 180 of the council meetings it alone lists since 2020 (2020-01-08 to 2026-09-09), where Legistar's minutes link is a later meeting's approval attachment (westminsterca.legistar1.com/westminsterca/attachments, 88 meetings) and an EventMinutesFile on 1. Of the 34 meetings both list, 28 had moved to a Legistar attachment and 5 held Granicus minutes, 2025-09-24's regular (48635, clip 818) and special (59358, clip 817) among the moved.",
    },
  }),
] as const satisfies readonly RegisteredBody[];
