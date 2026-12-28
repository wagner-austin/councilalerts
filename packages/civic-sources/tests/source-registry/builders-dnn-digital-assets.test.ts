import { describe, expect, it } from "vitest";

import { MeetingPlatform } from "@councilalerts/shared";
import { dnnDigitalAssetsStructuralSource, reconciliationActions } from "../../src/source-registry/builders/index.js";
import {
  CALIFORNIA_PUBLIC_POOL_TENANT_ID,
} from "../../src/source-registry/types/structural-parsers.js";

const ARGS = {
  jurisdiction: "villa-park",
  pageUrl: "https://villapark.org/Council-and-Committees/Council-Agenda-and-Minutes",
  body: "council",
  bodyName: "City Council",
  bodyType: "council",
  pollIntervalMinutes: 240,
} as const;

describe("dnnDigitalAssetsStructuralSource", () => {
  it("builds the watcher, its config naming the body's page, and the extraction actions", () => {
    expect(dnnDigitalAssetsStructuralSource(ARGS)).toEqual({
      tenantId: CALIFORNIA_PUBLIC_POOL_TENANT_ID,
      watcherName: "villa-park-council-dnn-digital-assets",
      sourceType: "dnn_digital_assets_structural",
      sourceConfig: {
        url: "https://villapark.org/Council-and-Committees/Council-Agenda-and-Minutes",
        jurisdiction: "villa-park",
        bodySlug: "council",
      },
      pollIntervalMinutes: 240,
      actions: [
        { type: "ingest_meeting", config: { platform: MeetingPlatform.DnnDigitalAssets, jurisdiction: "villa-park" } },
        { type: "extract_pdf", config: { source: "attachments", category: "villa-park.council.attachment" } },
        { type: "extract_pdf", config: { source: "agenda", category: "villa-park.council.agenda" } },
        { type: "extract_pdf", config: { source: "minutes", category: "villa-park.council.minutes" } },
        ...reconciliationActions("villa-park", "council"),
      ],
      bodyName: "City Council",
      platform: MeetingPlatform.DnnDigitalAssets,
      viewId: null,
      bodyType: "council",
    });
  });
});
