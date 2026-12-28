import { LoneMinutesReport } from "../../parsers/meeting/minutes-by-date.js";
import { GranicusAgendaHost } from "../types/granicus-agenda-host.js";
import { MinutesOwner } from "../types/minutes-host.js";
import { PlatformKeyType } from "@councilalerts/shared";
import type { RegisteredBody } from "../types/body.js";
import {
  cityCouncilBody,
  granicusStructuralSource,
  onbaseStructuralSource,
} from "../builders/index.js";

import { GRANICUS_COUNCIL } from "./granicus-council.js";

export const OC_GRANICUS_ONBASE_COUNCILS = [
  cityCouncilBody({
    jurisdiction: "aliso-viejo",
    cityName: "Aliso Viejo",
    notes:
      "Aliso Viejo City Council on Granicus (alisoviejoca.granicus.com, view 3). The view lists 453 meetings, AVCA committee and Public Facilities Corporation meetings among them; 42 since 2025-09-01, all with an agenda and a video and 36 with minutes, measured 2026-09-25.",
    meetingSource: granicusStructuralSource({
      ...GRANICUS_COUNCIL,
      jurisdiction: "aliso-viejo",
      granicusSubdomain: "alisoviejoca",
      viewId: 3,

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "rancho-santa-margarita",
    cityName: "Rancho Santa Margarita",
    notes:
      "Rancho Santa Margarita City Council on Granicus (cityofrsm.granicus.com, view 2). The view lists 582 meetings, Planning Commission meetings among them; 41 since 2025-09-01, all with an agenda and a video and 27 with minutes, measured 2026-09-25.",
    meetingSource: granicusStructuralSource({
      ...GRANICUS_COUNCIL,
      jurisdiction: "rancho-santa-margarita",
      granicusSubdomain: "cityofrsm",
      viewId: 2,

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "san-juan-capistrano",
    cityName: "San Juan Capistrano",
    notes:
      "San Juan Capistrano City Council on Granicus (sjc.granicus.com, view 2). The view lists 1602 meetings of about a dozen bodies (planning, design review, utilities, cultural heritage, youth advisory); 80 since 2025-09-01, all with an agenda and a video and 49 with minutes, measured 2026-09-25.",
    meetingSource: granicusStructuralSource({
      ...GRANICUS_COUNCIL,
      jurisdiction: "san-juan-capistrano",
      granicusSubdomain: "sjc",
      viewId: 2,

      minutesApprovals: {
        minutesOtherBodyNames: ["Successor Agency", "Housing Authority", "Public Financing Authority", "Public Financial Authority"],
        loneMinutesReport: LoneMinutesReport.Minutes,
      },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "tustin",
    cityName: "Tustin",
    notes:
      "Tustin City Council on Granicus (tustin.granicus.com, view 5; view 2 lists the same bodies with 72 fewer meetings). The view lists 1313 meetings, planning, community services, public art and investment committee meetings among them; 84 since 2025-09-01, 83 with an agenda, 66 with minutes and all with a video, measured 2026-09-25.",
    meetingSource: granicusStructuralSource({
      ...GRANICUS_COUNCIL,
      jurisdiction: "tustin",
      granicusSubdomain: "tustin",
      viewId: 5,

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.Minutes },
      parserMinutesJoin: true,
    }),
  }),
  cityCouncilBody({
    jurisdiction: "placentia",
    cityName: "Placentia",
    notes:
      "Placentia City Council on Granicus (placentia.granicus.com, view 4). The view lists 469 meetings, planning commission and historical and centennial committee meetings among them; 61 since 2025-09-01, all with an agenda, 60 with a video and 15 with minutes, measured 2026-09-25. The listing links minutes for 34 council meetings since 2020, all from late 2024 to 2025; the city publishes every council meeting's minutes on its Laserfiche public portal (repository r-d37070b7, Website-Public > City Council > City Council Minutes > 2020-2029, folder 180871, one folder per year, 168 documents on 2026-10-09), linked from the Meetings and Agendas page's Meeting Minutes tab, so the source declares that portal as its minutes host.",
    meetingSource: granicusStructuralSource({
      ...GRANICUS_COUNCIL,
      jurisdiction: "placentia",
      granicusSubdomain: "placentia",
      viewId: 4,

      minutesHost: {
        baseUrl: "https://portal.laserfiche.com/Portal",
        repo: "r-d37070b7",
        documentFolderIds: [180871],
        owner: MinutesOwner.Host,
      },

      minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
    }),
  }),
  cityCouncilBody({
    jurisdiction: "mission-viejo",
    cityName: "Mission Viejo",
    notes:
      "Mission Viejo City Council on OnBase Agenda Online (dms.missionviejo.gov, the bare instance) and on Granicus (missionviejo.granicus.com, view 25, the city's shared agenda view; view 12 is the same listing). The OnBase release server-renders meeting rows instead of Irvine's inline SearchResults JSON, so the council is listed through the dated Search query over its four meeting types: City Council Archive 104, Regular 105, Special 106, Workshop 107; the query reaches meetings from 1992 and renders the newest 100 of a larger span under a search-limit warning, so the span is halved until none does, measured 2026-10-19. The Granicus view lists 710 meetings from 2006, council, Planning and Transportation Commission and Community Services Commission among them; since 2020-01-01 it lists 252, of which the shared council filter keeps 139 (134 regular, 4 special, 1 study session), every one with an agenda page, minutes and a video, and drops the two commissions and one 'Special City Meeting', measured 2026-10-08. The view is the archive OnBase lacks and the recordings it transcribes.",
    meetingSource: onbaseStructuralSource({
      jurisdiction: "mission-viejo",
      baseUrl: "https://dms.missionviejo.gov",
      body: "council",
      bodyName: "City Council",
      bodyType: "council",
      instanceCode: "",

      meetingTypeNamePrefixes: ["City Council"],
      searchMeetingTypeIds: [104, 105, 106, 107],
      pollIntervalMinutes: 240,

      agendaDocType: "attachment",
    }),
    additionalMeetingSources: [
      granicusStructuralSource({
        ...GRANICUS_COUNCIL,
        jurisdiction: "mission-viejo",
        granicusSubdomain: "missionviejo",
        viewId: 25,

        agendaHost: GranicusAgendaHost.OnBase,

        itemsDeferTo: PlatformKeyType.OnbaseMtgId,

        minutesApprovals: { minutesOtherBodyNames: [], loneMinutesReport: LoneMinutesReport.CoverMemo },
      }),
    ],
    minutesSource: {
      watcherName: "mission-viejo-council-granicus",
      keyType: PlatformKeyType.GranicusClipId,
      evidence:
        "The OnBase instance's posted file of a meeting is often byte for byte the draft a later agenda's approval item filed first: City_Council_8220_Minutes_4_12_2022 extracted to 776d8b68, the 4/26 agenda's \"M041222.docx\", so it resolves to a document filed and checked under that later date, while every Granicus MinutesViewer copy is filed under its own meeting's date. On 2026-11-18, 98 of the 141 two-source meetings since 2020 held the OnBase file, 38 held a Granicus copy under the OnBase URL, and 5 held Granicus's own.",
    },
  }),
] as const satisfies readonly RegisteredBody[];
