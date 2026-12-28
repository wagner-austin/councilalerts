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

const VIEW_URL = "https://tustin.granicus.com/ViewPublisher.php?view_id=5";
const COUNCIL_AGENDA =
  "https://tustin.granicus.com/GeneratedAgendaViewer.php?view_id=5&event_id=evt-cc";
const PLANNING_AGENDA =
  "https://tustin.granicus.com/GeneratedAgendaViewer.php?view_id=5&event_id=evt-pc";

function serveMixedView(): void {
  const paths = new Map<string, StubResponse>();
  paths.set(
    toPath(VIEW_URL),
    okHtml(
      `<html><body><table>
        <tr>
          <td headers="Name">Regular Meeting of the City Council</td>
          <td>September 16, 2025</td>
          <td><a href="/AgendaViewer.php?view_id=5&clip_id=301&event_id=evt-cc">Agenda</a></td>
        </tr>
        <tr>
          <td headers="Name">Planning Commission Meeting</td>
          <td>September 9, 2025</td>
          <td><a href="/AgendaViewer.php?view_id=5&clip_id=302&event_id=evt-pc">Agenda</a></td>
        </tr>
      </table></body></html>`,
    ),
  );
  paths.set(toPath(COUNCIL_AGENDA), okHtml(ITEM_NO_ACTION_HTML));
  paths.set(toPath(PLANNING_AGENDA), okHtml(ITEM_NO_ACTION_HTML));
  stub.setResponsesByPath(paths);
}

const TUSTIN_COUNCIL = {
  granicusSubdomain: "tustin",
  viewId: 5,
  jurisdiction: "tustin",
  bodySlug: "council",
};

describe("parseGranicusStructural titlePattern", () => {
  it("files only the meetings whose name matches, case-insensitively, to the body", async () => {
    serveMixedView();
    const meetings = await parseGranicusStructural(
      { ...TUSTIN_COUNCIL, titlePattern: "city council" },
      makeStubBackedContext(),
    );
    expect(meetings.map((m) => [m.name, m.bodySlug, m.date])).toEqual([
      ["Regular Meeting of the City Council", "council", "2025-09-16"],
    ]);
    expect(stub.recorded.map((request) => request.path)).not.toContain(toPath(PLANNING_AGENDA));
  });

  it("takes every listed meeting when the view is the body's own", async () => {
    serveMixedView();
    const meetings = await parseGranicusStructural(TUSTIN_COUNCIL, makeStubBackedContext());
    expect(meetings.map((m) => m.name).sort()).toEqual([
      "Planning Commission Meeting",
      "Regular Meeting of the City Council",
    ]);
  });

  it("leaves notice postings out of the listing it observes, but still resolves them", async () => {

    const irvineView = "https://irvine.granicus.com/ViewPublisher.php?view_id=68";
    const continuance = "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7042";
    const paths = new Map<string, StubResponse>();
    paths.set(
      toPath(irvineView),
      okHtml(
        `<html><body><table>
          <tr><td headers="Name">CITY COUNCIL REGULAR MEETING</td><td>August 12, 2025</td>
            <td><a href="/AgendaViewer.php?view_id=68&clip_id=7040&event_id=evt-cc">Agenda</a></td></tr>
          <tr><td headers="Name">NOTICE OF CONTINUANCE - GENERAL PLAN AMENDMENT</td><td>August 13, 2025</td>
            <td><a href="/AgendaViewer.php?view_id=68&clip_id=7042">Agenda</a></td></tr>
          <tr><td headers="Name">REVISED AGENDA - CITY COUNCIL REGULAR MEETING</td><td>July 28, 2026</td>
            <td><a href="/AgendaViewer.php?view_id=68&clip_id=7465&event_id=evt-rev">Agenda</a></td></tr>
        </table></body></html>`,
      ),
    );
    paths.set(toPath("https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=evt-cc"), okHtml(ITEM_NO_ACTION_HTML));
    paths.set(toPath("https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=evt-rev"), okHtml(ITEM_NO_ACTION_HTML));
    paths.set(toPath(continuance), okHtml(ITEM_NO_ACTION_HTML));
    stub.setResponsesByPath(paths);
    const observed: SourceObservation[] = [];
    const ctx = buildParserContext({
      httpClient: createRealHttpClient({ middleware: [rewriteGranicusToStub(stub.url)] }),
      getKnownPlatformKeys: async (_j: string, _b: string, observation: SourceObservation) => {
        observed.push(observation);
        return new Set<string>();
      },
    });
    const meetings = await parseGranicusStructural(
      { granicusSubdomain: "irvine", viewId: 68, jurisdiction: "irvine", bodySlug: "council" },
      ctx,
    );
    expect(observed).toEqual([

      {
        count: 2,
        candidateCount: 2,
        newestMeetingDate: "2026-07-28",
        sinceFloorCount: 2,
        recordingsSinceFloor: [
          { member: "granicus_clip_id:7040", recording: "https://irvine.granicus.com/player/clip/7040?view_id=68" },
          { member: "granicus_clip_id:7465", recording: "https://irvine.granicus.com/player/clip/7465?view_id=68" },
        ],
        unfiled: [],
      },
    ]);
    expect(meetings.map((m) => m.name).sort()).toEqual([
      "CITY COUNCIL REGULAR MEETING",
      "NOTICE OF CONTINUANCE - GENERAL PLAN AMENDMENT",
      "REVISED AGENDA - CITY COUNCIL REGULAR MEETING",
    ]);
  });

  it("reads a view through its last meeting date, from the agenda its drop-down names", async () => {

    const lagunaView = "https://lagunabeachcity.granicus.com/ViewPublisher.php?view_id=3";
    const row = (date: string, clip: string): string =>
      `<tr><td headers="Name">City Council Meeting</td><td>${date}</td>
        <td><form name="multiDocForm"><select name="multiDocSelect">
          <option selected disabled="disabled">Documents...</option>
          <option value="//lagunabeachcity.granicus.com/AgendaViewer.php?view_id=3&clip_id=${clip}">Agenda</option>
          <option value="//lagunabeachcity.granicus.com/MinutesViewer.php?view_id=3&clip_id=${clip}&doc_id=recap">Recap</option>
          <option value="//lagunabeachcity.granicus.com/MinutesViewer.php?view_id=3&clip_id=${clip}&doc_id=minutes">Minutes</option>
        </select></form></td>
        <td><a href="javascript:void(0);" onclick="window.open('//lagunabeachcity.granicus.com/MediaPlayer.php?view_id=3&clip_id=${clip}','player')">Video</a></td></tr>`;
    const paths = new Map<string, StubResponse>();
    paths.set(
      toPath(lagunaView),
      okHtml(`<html><body><table>${row("Sep 9, 2025", "2750")}${row("Aug 11, 2025", "2741")}</table></body></html>`),
    );
    paths.set(
      toPath("https://lagunabeachcity.granicus.com/AgendaViewer.php?view_id=3&clip_id=2741"),
      okHtml(ITEM_NO_ACTION_HTML),
    );
    stub.setResponsesByPath(paths);
    const meetings = await parseGranicusStructural(
      {
        granicusSubdomain: "lagunabeachcity",
        viewId: 3,
        jurisdiction: "laguna-beach",
        bodySlug: "council",
        granicusLastMeetingDate: "2025-08-11",
      },
      makeStubBackedContext(),
    );
    expect(meetings.map((m) => [m.date, m.agendaUrl, m.minutesUrl])).toEqual([
      [
        "2025-08-11",
        "https://lagunabeachcity.granicus.com/AgendaViewer.php?view_id=3&clip_id=2741",
        "https://lagunabeachcity.granicus.com/MinutesViewer.php?view_id=3&clip_id=2741&doc_id=minutes",
      ],
    ]);
    expect(stub.recorded.map((request) => request.path)).not.toContain(
      toPath("https://lagunabeachcity.granicus.com/AgendaViewer.php?view_id=3&clip_id=2750"),
    );
  });

  it.each(["New Event", "", "   "])("defers the unnamed event %j until its body can be identified", async (eventName) => {

    const anaheimView = "https://anaheim.granicus.com/ViewPublisher.php?view_id=2";
    const council = "https://anaheim.granicus.com/GeneratedAgendaViewer.php?view_id=2&event_id=1878";
    const unnamed = "https://anaheim.granicus.com/GeneratedAgendaViewer.php?view_id=2&event_id=1880";
    const paths = new Map<string, StubResponse>();
    paths.set(
      toPath(anaheimView),
      okHtml(
        `<html><body><table>
          <tr><td headers="Name">City Council</td><td>October 13, 2026</td>
            <td><a href="/AgendaViewer.php?view_id=2&event_id=1878">Agenda</a></td></tr>
          <tr><td headers="Name">${eventName}</td><td>October 19, 2026</td>
            <td><a href="/AgendaViewer.php?view_id=2&event_id=1880">Agenda</a></td></tr>
        </table></body></html>`,
      ),
    );
    paths.set(toPath(council), okHtml(ITEM_NO_ACTION_HTML));
    paths.set(toPath(unnamed), okHtml(ITEM_NO_ACTION_HTML));
    stub.setResponsesByPath(paths);
    const meetings = await parseGranicusStructural(
      {
        granicusSubdomain: "anaheim",
        viewId: 2,
        jurisdiction: "anaheim",
        bodySlug: "council",
        titlePattern: "^(?!planning commission)",
      },
      makeStubBackedContext(),
    );
    expect(meetings.map((m) => [m.name, m.date])).toEqual([["City Council", "2026-10-13"]]);
    expect(stub.recorded.map((request) => request.path)).not.toContain(toPath(unnamed));
  });

  it("excludes subcommittee rows from council bodies while keeping them on subcommittee bodies", async () => {
    const irvineView = "https://irvine.granicus.com/ViewPublisher.php?view_id=68";
    const subAgenda = "https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=evt-sub";
    const ccAgenda = "https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=evt-cc";
    const paths = new Map<string, StubResponse>([
      [
        toPath(irvineView),
        okHtml(
          `<html><body><table>
            <tr><td headers="Name">CITY COUNCIL REGULAR MEETING</td><td>February 14, 2023</td>
              <td><a href="/AgendaViewer.php?view_id=68&clip_id=6007&event_id=evt-cc">Agenda</a></td></tr>
            <tr><td headers="Name">COUNCIL EXPANSION/DISTRICTING SUBCOMMITTEE MEETING</td><td>February 7, 2023</td>
              <td><a href="/AgendaViewer.php?view_id=68&clip_id=6006&event_id=evt-sub">Agenda</a></td></tr>
          </table></body></html>`,
        ),
      ],
      [toPath(ccAgenda), okHtml(ITEM_NO_ACTION_HTML)],
      [toPath(subAgenda), okHtml(ITEM_NO_ACTION_HTML)],
    ]);
    stub.setResponsesByPath(paths);

    const councilMeetings = await parseGranicusStructural(
      { granicusSubdomain: "irvine", viewId: 68, jurisdiction: "irvine", bodySlug: "council" },
      makeStubBackedContext(),
    );
    expect(councilMeetings.map((m) => m.name)).toEqual(["CITY COUNCIL REGULAR MEETING"]);
    expect(stub.recorded.map((request) => request.path)).not.toContain(toPath(subAgenda));

    const subcommitteeMeetings = await parseGranicusStructural(
      { granicusSubdomain: "irvine", viewId: 68, jurisdiction: "irvine", bodySlug: "districting-subcommittee" },
      makeStubBackedContext(),
    );
    expect(subcommitteeMeetings.map((m) => m.name).sort()).toEqual([
      "CITY COUNCIL REGULAR MEETING",
      "COUNCIL EXPANSION/DISTRICTING SUBCOMMITTEE MEETING",
    ]);
  });

  it("drops clip-only _Granicus Export rows while keeping export rows that carry an event, agenda, or minutes", async () => {
    const irvineView = "https://irvine.granicus.com/ViewPublisher.php?view_id=68";
    const evtAgenda = "https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=evt-exp";
    const clipAgenda = "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7585";
    const paths = new Map<string, StubResponse>([
      [
        toPath(irvineView),
        okHtml(
          `<html><body><table>
            <tr><td headers="Name">CC Meeting October 13 2026_Granicus Export</td><td>October 13, 2026</td>
              <td><a href="/MediaPlayer.php?view_id=68&clip_id=7583">Video</a></td></tr>
            <tr><td headers="Name">CC Meeting October 20 2026_Granicus Export</td><td>October 20, 2026</td>
              <td><a href="/AgendaViewer.php?view_id=68&clip_id=7584&event_id=evt-exp">Agenda</a></td></tr>
            <tr><td headers="Name">CC Meeting October 27 2026_Granicus Export</td><td>October 27, 2026</td>
              <td><a href="/AgendaViewer.php?view_id=68&clip_id=7585">Agenda</a></td></tr>
            <tr><td headers="Name">CC Meeting November 3 2026_Granicus Export</td><td>November 3, 2026</td>
              <td><a href="/MediaPlayer.php?view_id=68&clip_id=7586">Video</a>
                  <a href="/MinutesViewer.php?view_id=68&clip_id=7586">Minutes</a></td></tr>
          </table></body></html>`,
        ),
      ],
      [toPath(evtAgenda), okHtml(ITEM_NO_ACTION_HTML)],
      [toPath(clipAgenda), okHtml(ITEM_NO_ACTION_HTML)],
    ]);
    stub.setResponsesByPath(paths);

    const meetings = await parseGranicusStructural(
      { granicusSubdomain: "irvine", viewId: 68, jurisdiction: "irvine", bodySlug: "council" },
      makeStubBackedContext(),
    );
    expect(meetings.map((m) => m.name).sort()).toEqual([
      "CC Meeting November 3 2026_Granicus Export",
      "CC Meeting October 20 2026_Granicus Export",
      "CC Meeting October 27 2026_Granicus Export",
    ]);
  });

  it("refuses a pattern that is not a regex rather than matching nothing", async () => {
    serveMixedView();
    await expect(
      parseGranicusStructural({ ...TUSTIN_COUNCIL, titlePattern: "city (council" }, makeStubBackedContext()),
    ).rejects.toThrow(/titlePattern/);
  });
});
