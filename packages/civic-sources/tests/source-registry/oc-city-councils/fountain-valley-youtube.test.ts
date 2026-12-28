import { describe, expect, it } from "vitest";

import { SOURCE_REGISTRY } from "../../../src/source-registry/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../../src/source-registry/types/structural-parsers.js";

const EXPECTED_PATTERN =
  "(?:(?:city\\s+)?coun?cil\\b(?!.*candidates\\s+forum)|fountain\\s+valley\\s+study\\s+session\\b)";

describe("Fountain Valley's council YouTube source", () => {
  it("declares the city's channel, its council title pattern and the transcribe actions", () => {
    const council = SOURCE_REGISTRY.filter((body) => body.jurisdiction === "fountain-valley" && body.body === "council");
    expect(council.map((body) => body.documentSources)).toEqual([
      [
        {
          tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
          watcherName: "fountain-valley-council-youtube",
          sourceType: "youtube_channel",
          sourceConfig: {
            channelId: "UCXhvZ5hWdXaWfrXAhh9x5ZQ",
            titlePattern: EXPECTED_PATTERN,
          },
          pollIntervalMinutes: 360,
          actions: [
            { type: "transcribe_meeting", config: { bodySlug: "council", jurisdiction: "fountain-valley" } },
            { type: "redrive_failed_transcriptions", config: { bodySlug: "council", jurisdiction: "fountain-valley" } },
          ],
        },
      ],
    ]);
  });

  it("matches every captured council and study-session title on @CityofFV and rejects non-council videos", () => {
    const pattern = new RegExp(EXPECTED_PATTERN, "i");
    const keep = [
      "Fountain Valley City Council Meeting PT. 2 12-15-2026",
      "Fountain Valley City Council Meeting 12-15-2026",
      "Fountain Valley City Council Special Meeting 12-03-2026",
      "Fountain Valley City Council Meeting 12-01-2026",
      "Fountain Valley City Council Special Meeting 11-23-2026",
      "Fountain Valley Council Meeting_11-17-2026",
      "Fountain Valley Council Meeting_11-3-2026",
      "Fountain Valley Council Meeting_10-20-2026",
      "Fountain Valley Study Session  10-6-2026",
      "Fountain Valley Council Meeting  9-15--2026",
      "Fountain Valley Study Session 9-15--2026",
      "Fountain Valley Study Session 9-1-2026",
      "Fountain Valley Council Meeting 8-18-2026",
      "Fountain Valley Council Meeting 7-14-2026",
      "Fountain Valley City Coucil Special Meeting 6-30-2026",
    ];
    const drop = [
      "2026 Fountain Valley City Council Candidates Forum rev",
      "Fountain Valley Planning Meeting 12-9-2026",
      "Fountain Valley Planning Commission Meeting 9-9-2026",
      "Fountain Valley Town Hall Meeting 9-30-2025",
      "2026 State of the City",
      "October 23 Measure HH Meeting",
    ];
    expect(keep.filter((t) => !pattern.test(t))).toEqual([]);
    expect(drop.filter((t) => pattern.test(t))).toEqual([]);
  });
});
