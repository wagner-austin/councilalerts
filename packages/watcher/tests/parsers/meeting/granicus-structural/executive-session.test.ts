import { describe, expect, it } from "vitest";
import { MeetingType } from "@councilalerts/civic-sources";
import type { StubResponse } from "@councilalerts/shared";

import { parseGranicusStructural } from "../../../../src/parsers/meeting/granicus-structural/index.js";
import { installGranicusStubFixture, makeStubBackedContext, okHtml, stub, toPath } from "./_harness.js";

installGranicusStubFixture();

const SJC_4049_AGENDA_HTML = `<html><body>
<div><center>
  <span>AGENDA</span><br/>
  <strong>CITY OF SAN JUAN CAPISTRANO<br/>City Council</strong>
  <table><tbody><tr><td><strong>Regular Meeting</strong></td><td><strong>October 6, 2026</strong></td></tr></tbody></table>
</center></div>
<table><tbody><tr><td class="numberspace"><strong>A.</strong></td><td><strong><u>ORGANIZATION:</u></strong></td></tr></tbody></table>
<blockquote>
  <table><tbody><tr><td class="numberspace">1.</td><td>EXECUTIVE SESSION -- CALL TO ORDER: 3:00 p.m.</td></tr></tbody></table>
  <table><tbody><tr><td class="numberspace">2.</td><td>ROLL CALL</td></tr></tbody></table>
</blockquote>
</body></html>`;

describe("parseGranicusStructural executive-session typing (SJC event 4049)", () => {
  it("types SJC event 4049 as closed-session even when AgendaViewer prints a Regular Meeting masthead", async () => {
    const viewUrl = "https://sjc.granicus.com/ViewPublisher.php?view_id=2";
    const agendaUrl = "https://sjc.granicus.com/GeneratedAgendaViewer.php?view_id=2&event_id=4049";
    const paths = new Map<string, StubResponse>([
      [
        toPath(viewUrl),
        okHtml(
          `<html><body><table>
            <tr>
              <td headers="Date">Oct 6, 2026 - 3:00 PM</td>
              <td headers="Name">City Council Meeting (Executive Session)</td>
              <td><a href="/AgendaViewer.php?view_id=2&event_id=4049">Agenda</a></td>
            </tr>
          </table></body></html>`,
        ),
      ],
      [toPath(agendaUrl), okHtml(SJC_4049_AGENDA_HTML)],
    ]);
    stub.setResponsesByPath(paths);

    const meetings = await parseGranicusStructural(
      {
        granicusSubdomain: "sjc",
        viewId: 2,
        jurisdiction: "san-juan-capistrano",
        bodySlug: "council",
      },
      makeStubBackedContext(),
    );

    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.meetingType).toBe(MeetingType.ClosedSession);
    expect(meetings[0]?.name).toBe("City Council Meeting (Executive Session)");
  });

  it("still takes the printed sitting when the Granicus listing name names no type", async () => {
    const viewUrl = "https://sjc.granicus.com/ViewPublisher.php?view_id=2";
    const agendaUrl = "https://sjc.granicus.com/GeneratedAgendaViewer.php?view_id=2&event_id=4050";
    const specialHtml = SJC_4049_AGENDA_HTML.replace("Regular Meeting", "Special Meeting");
    const paths = new Map<string, StubResponse>([
      [
        toPath(viewUrl),
        okHtml(
          `<html><body><table>
            <tr>
              <td headers="Date">Oct 20, 2026 - 5:00 PM</td>
              <td headers="Name">City Council Meeting</td>
              <td><a href="/AgendaViewer.php?view_id=2&event_id=4050">Agenda</a></td>
            </tr>
          </table></body></html>`,
        ),
      ],
      [toPath(agendaUrl), okHtml(specialHtml)],
    ]);
    stub.setResponsesByPath(paths);

    const meetings = await parseGranicusStructural(
      {
        granicusSubdomain: "sjc",
        viewId: 2,
        jurisdiction: "san-juan-capistrano",
        bodySlug: "council",
      },
      makeStubBackedContext(),
    );

    expect(meetings).toHaveLength(1);
    expect(meetings[0]?.meetingType).toBe(MeetingType.Special);
  });
});
