import type { RegisteredBody } from "../types/body.js";
import {
  granicusStructuralSource,
} from "../builders/index.js";
import {
  IRVINE_GRANICUS,
  irvineOnbaseObpa,
} from "./builders.js";
import { SCORECARD_FLOOR_DATE } from "../../source-registry/types/archive-floor.js";

export const IRVINE_COUNCIL_BODIES: readonly RegisteredBody[] = [
  {
    jurisdiction: "irvine",
    ingestionTier: "full",
    body: "council",
    notes:
      "Irvine City Council — agendas, minutes, transcripts, staff reports, attachments, memos, Granicus video metadata",
    categories: [
      { docType: "agenda", description: "Irvine City Council agenda PDF" },
      { docType: "minutes", description: "Irvine City Council minutes PDF" },
      {
        docType: "transcript",
        description: "Irvine City Council meeting transcript",
      },
      {
        docType: "attachment",
        description:
          "Irvine City Council agenda-item attachment (default for non-staff-report PDFs: correspondence, errata, supplementals)",
      },
      {
        docType: "staff-report",
        description: "Irvine City Council formal staff report PDF",
      },
      {
        docType: "video",
        description: "Irvine City Council Granicus video metadata",
      },
      {
        docType: "memo",
        description:
          "Irvine City Council memorandum or policy memo from any council member",
      },
      {
        docType: "ordinance",
        description:
          "Irvine City Council ordinance — standalone legal document adopted by council vote (e.g. \"ORDINANCE #92-03\"). Not meeting-bound at the OnBase OBPA level (no MEETING DATE keyword on doc type 229; only NUMBER + KEYWORDS), so the schema does NOT require meetingDate. The adoption date lives in the OCR'd PDF text (\"ADOPTED THIS Nth DAY OF MONTH, YEAR\") and surfaces via content search.",
      },
    ],
    archiveFloorDate: SCORECARD_FLOOR_DATE,
    meetingSources: [
      granicusStructuralSource({
        ...IRVINE_GRANICUS,
        body: "council",
        bodyName: "City Council",
        bodyType: "council",
        viewId: 68,
        pollIntervalMinutes: 60,
      }),
    ],
    documentSources: [
      irvineOnbaseObpa({
        body: "council",

        docTypeId: 222,
        searchText: "council",
        category: "irvine.council.minutes",
        suffix: "minutes",
      }),
      irvineOnbaseObpa({
        body: "council",
        docTypeId: 229,
        searchText: "ordinance",
        category: "irvine.council.ordinance",
        suffix: "ordinances",
      }),
    ],
  },
] as const satisfies readonly RegisteredBody[];
