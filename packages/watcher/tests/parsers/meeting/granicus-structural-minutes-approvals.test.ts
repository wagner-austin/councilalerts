import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createRealHttpClient,
  knownPlatformKeyMember,
  PlatformKeyType,
  startStubServer,
  type StubResponse,
  type StubServer,
} from "@councilalerts/shared";

import { parseGranicusStructural } from "../../../src/parsers/meeting/granicus-structural/index.js";
import type { ParserContext } from "../../../src/parsers/registry.js";
import { buildParserContext } from "../../_test-hooks.js";
import { EMPTY_HTML, makeItemHtml } from "../../clients/granicus/structural/_harness.js";
import { okHtml, rewriteGranicusToStub } from "./granicus-structural/_harness.js";

const VIEW_PATH = "/ViewPublisher.php?view_id=5";

function row(name: string, date: string, clip: string, minutes: boolean): string {
  const links =
    `<a href="//tustin.granicus.com/AgendaViewer.php?view_id=5&clip_id=${clip}&event_id=evt-${clip}">Agenda</a>` +
    (minutes ? `<a href="//tustin.granicus.com/MinutesViewer.php?view_id=5&clip_id=${clip}">Minutes</a>` : "");
  return `<tr><td headers="Name">${name}</td><td>${date}</td><td>${links}</td></tr>`;
}

const PUBLISHER =
  "<html><body><table>" +
  row("Regular Meeting of the City Council", "November 17, 2020", "1906", false) +
  row("Special Meeting of the City Council", "November 3, 2020", "1900", false) +
  row("Regular Meeting of the City Council", "October 20, 2020", "1886", true) +
  row("Regular Meeting of the City Council", "October 6, 2020", "1881", false) +
  row("Regular Meeting of the City Council", "September 15, 2020", "1870", false) +
  "</table></body></html>";

const CLIPS = ["1906", "1900", "1886", "1881", "1870"] as const;

function agendaPath(clip: string): string {
  return `/GeneratedAgendaViewer.php?view_id=5&event_id=evt-${clip}`;
}

const report = (clip: string, metaId: string): string =>
  `https://tustin.granicus.com/MetaViewer.php?view_id=5&event_id=evt-${clip}&meta_id=${metaId}`;

function approval(clip: string, number: string, held: string, metaId: string): string {
  return (
    makeItemHtml(number, `APPROVAL OF MINUTES - THE REGULAR MEETING OF THE CITY COUNCIL HELD ON ${held}`, "Approve the minutes.") +
    `<blockquote dir="ltr"><div><a href="${report(clip, metaId)}">AGENDA REPORT</a></div></blockquote>`
  );
}

const AGENDA_1886 = `<html><body>${approval("1886", "2", "OCTOBER 6, 2020", "120946")}${approval("1886", "3", "SEPTEMBER 15, 2020", "120947")}</body></html>`;

const AGENDA_1906 = `<html><body>${approval("1906", "2", "OCTOBER 20, 2020 AND THE SPECIAL MEETING HELD ON NOVEMBER 3, 2020", "121420")}</body></html>`;

const REPORT_1906_PATH = "/MetaViewer.php?view_id=5&event_id=evt-1906&meta_id=121420";

function sourceConfig(declared: boolean): Record<string, unknown> {
  return {
    viewId: 5,
    bodySlug: "council",
    jurisdiction: "tustin",
    granicusSubdomain: "tustin",
    ...(declared ? { granicusLoneMinutesReport: "minutes" } : {}),
  };
}

function member(clip: string): string {
  return knownPlatformKeyMember(PlatformKeyType.GranicusEventId, `evt-${clip}`);
}

describe("parseGranicusStructural with declared minutes approvals", () => {
  let stub: StubServer;

  beforeEach(async () => {
    stub = await startStubServer();
    stub.setResponsesByPathQueue(
      new Map<string, readonly StubResponse[]>([
        [VIEW_PATH, [okHtml(PUBLISHER)]],
        ...CLIPS.map((clip): [string, readonly StubResponse[]] => [
          agendaPath(clip),
          [okHtml(clip === "1886" ? AGENDA_1886 : clip === "1906" ? AGENDA_1906 : EMPTY_HTML)],
        ]),

        [REPORT_1906_PATH, [okHtml(EMPTY_HTML)]],
      ]),
    );
  });

  afterEach(async () => {
    await stub.stop();
  });

  function context(known: readonly string[], awaiting: readonly string[], onAwaiting?: () => void): ParserContext {
    return buildParserContext({
      httpClient: createRealHttpClient({ middleware: [rewriteGranicusToStub(stub.url)] }),
      getKnownPlatformKeys: async () => new Set(known.map(member)),
      getPlatformKeysAwaitingMinutes: async () => {
        onAwaiting?.();
        return new Set(awaiting.map(member));
      },
    });
  }

  function agendasRead(): readonly string[] {
    return stub.recorded
      .map((r) => r.path)
      .filter((p) => p.startsWith("/GeneratedAgendaViewer.php"))
      .sort();
  }

  function reportReads(): number {
    return stub.recorded.filter((r) => r.path === REPORT_1906_PATH).length;
  }

  it("fills a resolved meeting from the join and resolves again a settled meeting awaiting minutes the join names", async () => {

    const meetings = await parseGranicusStructural(sourceConfig(true), context(["1881", "1900"], ["1881", "1900"]));

    expect(meetings.map((m) => [m.date, m.minutesUrl])).toEqual([
      ["2020-11-17", null],
      ["2020-10-20", "https://tustin.granicus.com/MinutesViewer.php?view_id=5&clip_id=1886"],
      ["2020-09-15", report("1886", "120947")],
      ["2020-10-06", report("1886", "120946")],
    ]);
    expect(agendasRead()).toEqual([agendaPath("1870"), agendaPath("1881"), agendaPath("1886"), agendaPath("1906")]);
    expect(reportReads()).toBe(1);
  });

  it("asks for the awaiting set when approvals are declared even with no host, and re-reads nothing the join does not name", async () => {
    let asked = 0;

    const meetings = await parseGranicusStructural(
      sourceConfig(true),
      context(["1900", "1886", "1881", "1870"], ["1900"], () => {
        asked += 1;
      }),
    );

    expect(asked).toBe(1);
    expect(meetings.map((m) => [m.date, m.minutesUrl])).toEqual([["2020-11-17", null]]);
    expect(agendasRead()).toEqual([agendaPath("1906")]);
  });

  it("reads no approval and asks for no awaiting set when the source declares none", async () => {
    let asked = 0;
    const meetings = await parseGranicusStructural(
      sourceConfig(false),
      context(["1881", "1900"], ["1881", "1900"], () => {
        asked += 1;
      }),
    );

    expect(asked).toBe(0);
    expect(meetings.map((m) => [m.date, m.minutesUrl])).toEqual([
      ["2020-11-17", null],
      ["2020-10-20", "https://tustin.granicus.com/MinutesViewer.php?view_id=5&clip_id=1886"],
      ["2020-09-15", null],
    ]);
    expect(agendasRead()).toEqual([agendaPath("1870"), agendaPath("1886"), agendaPath("1906")]);
    expect(reportReads()).toBe(0);
  });
});
