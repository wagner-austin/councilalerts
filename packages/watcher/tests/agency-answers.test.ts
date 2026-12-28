import { describe, expect, it } from "vitest";

import { agencySendsAgainOn } from "../src/agency-answers.js";

const AGENDA_4556 = "https://newportbeach.legistar1.com/newportbeach/meetings/2026/5/4556_A_City_Council_26-05-26_Agenda.pdf";

describe("agencySendsAgainOn", () => {
  it("sends a 404 from the Legistar file host again, transient 403/429 from legistar.com, and a gateway's failure from any host", () => {
    expect([
      agencySendsAgainOn(AGENDA_4556, 404),
      agencySendsAgainOn("https://newportbeach.legistar1.com/newportbeach/attachments/75cf0725-bd40-4c0f-87d2-8558b6282d8c.pdf", 404),
      agencySendsAgainOn("https://legistar1.com/x.pdf", 404),
      agencySendsAgainOn("https://webapi.legistar.com/v1/costamesa/matters/3226/texts/3491", 403),
      agencySendsAgainOn("https://fullerton.legistar.com/MeetingDetail.aspx?LEGID=1058", 403),
      agencySendsAgainOn("https://legistar.com/", 429),
      agencySendsAgainOn("https://lakeforest.primegov.com/Portal/Meeting?meetingTemplateId=7551", 502),
      agencySendsAgainOn(AGENDA_4556, 503),
      agencySendsAgainOn(AGENDA_4556, 504),
    ]).toEqual([true, true, true, true, true, true, true, true, true]);
  });

  it("returns another host's 404, non-Legistar 403s, and every other status as received", () => {
    expect([
      agencySendsAgainOn("https://newportbeach.legistar.com/MeetingDetail.aspx?LEGID=4556", 404),
      agencySendsAgainOn("https://notlegistar1.com/x.pdf", 404),
      agencySendsAgainOn("https://notlegistar.com/v1/x", 403),
      agencySendsAgainOn("https://san-clemente.granicus.com/player/clip/90", 403),
      agencySendsAgainOn("https://www.san-clemente.org/home/showpublisheddocument/53722/637038205416130000", 404),
      agencySendsAgainOn(AGENDA_4556, 410),
      agencySendsAgainOn(AGENDA_4556, 403),
      agencySendsAgainOn(AGENDA_4556, 200),
    ]).toEqual([false, false, false, false, false, false, false, false]);
  });
});
