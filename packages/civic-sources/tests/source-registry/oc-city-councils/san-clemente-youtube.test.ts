import { describe, expect, it } from "vitest";

import { SOURCE_REGISTRY } from "../../../src/source-registry/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../../src/source-registry/types/structural-parsers.js";

describe("San Clemente's council YouTube source", () => {
  it("declares the city's channel, its council's title pattern and the transcribe action, and no other document source", () => {
    const council = SOURCE_REGISTRY.filter((body) => body.jurisdiction === "san-clemente" && body.body === "council");
    expect(council.map((body) => body.documentSources)).toEqual([
      [
        {
          tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
          watcherName: "san-clemente-council-youtube",
          sourceType: "youtube_channel",
          sourceConfig: { channelId: "UCMJuEbFMmHeG8RBe-m6s7JQ", titlePattern: "city council" },
          pollIntervalMinutes: 360,

          actions: [
            { type: "transcribe_meeting", config: { bodySlug: "council", jurisdiction: "san-clemente" } },
            { type: "redrive_failed_transcriptions", config: { bodySlug: "council", jurisdiction: "san-clemente" } },
          ],
        },
      ],
    ]);
  });
});
