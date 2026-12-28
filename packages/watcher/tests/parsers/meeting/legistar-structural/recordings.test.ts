import { describe, expect, it } from "vitest";
import type { SourceObservation } from "@councilalerts/civic-sources";

import {
  _setClientFactoryForTesting,
  parseLegistarStructural,
} from "../../../../src/parsers/meeting/legistar-structural/orchestrator.js";
import { buildParserContext } from "../../../_test-hooks.js";
import { SOURCE_CONFIG, event, installLegistarFixture, makeFakeClient } from "./_harness.js";

installLegistarFixture();

describe("parseLegistarStructural recordings", () => {
  it("counts the events since 2020 carrying EventMedia, and stores each one's player link as its videoUrl", async () => {
    const client = makeFakeClient({
      events: [
        event(1391, "2024-01-24", { media: "928" }),
        event(1392, "2024-02-28", { media: "945" }),

        event(1393, "2024-03-27"),

        event(900, "2019-11-20", { media: "512" }),
      ],
      matters: [],
      attachmentsByMatterId: new Map(),
    });
    _setClientFactoryForTesting(() => client);
    const observed: SourceObservation[] = [];
    const out = await parseLegistarStructural(
      SOURCE_CONFIG,
      buildParserContext({
        getKnownPlatformKeys: async (_j, _b, observation) => {
          observed.push(observation);
          return new Set<string>();
        },
      }),
    );

    expect(observed.map((o) => [o.sinceFloorCount, o.recordingsSinceFloor])).toEqual([
      [
        3,
        [
          { member: "legistar_event_id:1391", recording: "https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=928&Mode2=Video" },
          { member: "legistar_event_id:1392", recording: "https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=945&Mode2=Video" },
        ],
      ],
    ]);
    expect(new Map(out.map((m) => [m.platformKeys[0]?.keyValue, m.videoUrl]))).toEqual(
      new Map([
        ["1391", "https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=928&Mode2=Video"],
        ["1392", "https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=945&Mode2=Video"],
        ["1393", null],
        ["900", "https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=512&Mode2=Video"],
      ]),
    );
  });
});
