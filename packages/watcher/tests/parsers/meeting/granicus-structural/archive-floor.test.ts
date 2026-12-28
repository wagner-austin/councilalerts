import { describe, expect, it } from "vitest";
import { type SourceObservation } from "@councilalerts/civic-sources";
import { createRealHttpClient, type StubResponse } from "@councilalerts/shared";
import { parseGranicusStructural } from "../../../../src/parsers/meeting/granicus-structural/index.js";
import { buildParserContext } from "../../../_test-hooks.js";
import { ITEM_NO_ACTION_HTML } from "../../../clients/granicus/structural/_harness.js";
import {
  installGranicusStubFixture,
  makeStubBackedContext,
  okHtml,
  rewriteGranicusToStub,
  stub,
  toPath,
} from "./_harness.js";

installGranicusStubFixture();

const VIEW_URL = "https://westminsterca.granicus.com/ViewPublisher.php?view_id=2";
const OLD_AGENDA = "https://westminsterca.granicus.com/AgendaViewer.php?view_id=2&clip_id=278";
const NEW_AGENDA =
  "https://westminsterca.granicus.com/GeneratedAgendaViewer.php?view_id=2&event_id=evt-2021";

const WESTMINSTER_COUNCIL = {
  granicusSubdomain: "westminsterca",
  viewId: 2,
  jurisdiction: "westminster",
  bodySlug: "council",
};

function serveTwoEraView(serveOldAgenda: boolean): void {
  const paths = new Map<string, StubResponse>();
  paths.set(
    toPath(VIEW_URL),
    okHtml(
      `<html><body><table>
        <tr>
          <td headers="Name">City Council</td>
          <td>June 1, 2021</td>
          <td><a href="/AgendaViewer.php?view_id=2&clip_id=600&event_id=evt-2021">Agenda</a></td>
        </tr>
        <tr>
          <td headers="Name">City Council</td>
          <td>June 8, 2016</td>
          <td><a href="/AgendaViewer.php?view_id=2&clip_id=278">Agenda</a></td>
        </tr>
      </table></body></html>`,
    ),
  );
  paths.set(toPath(NEW_AGENDA), okHtml(ITEM_NO_ACTION_HTML));
  if (serveOldAgenda) paths.set(toPath(OLD_AGENDA), okHtml(ITEM_NO_ACTION_HTML));
  stub.setResponsesByPath(paths);
}

describe("parseGranicusStructural archive floor", () => {
  it("counts a pre-floor meeting in the observation but neither fetches nor emits it", async () => {
    serveTwoEraView(false);
    const observed: SourceObservation[] = [];
    const ctx = buildParserContext({
      httpClient: createRealHttpClient({ middleware: [rewriteGranicusToStub(stub.url)] }),
      archiveFloorDate: "2020-01-01",
      getKnownPlatformKeys: async (_j: string, _b: string, observation: SourceObservation) => {
        observed.push(observation);
        return new Set<string>();
      },
    });

    const meetings = await parseGranicusStructural(WESTMINSTER_COUNCIL, ctx);

    expect(meetings.map((m) => m.date)).toEqual(["2021-06-01"]);
    expect(observed).toEqual([

      {
        count: 2,
        candidateCount: 2,
        newestMeetingDate: "2021-06-01",
        sinceFloorCount: 1,
        recordingsSinceFloor: [{ member: "granicus_clip_id:600", recording: "https://westminsterca.granicus.com/player/clip/600?view_id=2" }],
        unfiled: [],
      },
    ]);
    const requested = stub.recorded.map((request) => request.path);
    expect(requested).toContain(toPath(NEW_AGENDA));
    expect(requested).not.toContain(toPath(OLD_AGENDA));
  });

  it("resolves every listed meeting when the body declares no floor", async () => {
    serveTwoEraView(true);

    const meetings = await parseGranicusStructural(WESTMINSTER_COUNCIL, makeStubBackedContext());

    expect(meetings.map((m) => m.date).sort()).toEqual(["2016-06-08", "2021-06-01"]);
  });
});
