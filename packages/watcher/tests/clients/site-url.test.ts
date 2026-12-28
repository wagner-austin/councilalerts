import { describe, expect, it } from "vitest";

import { resolveSiteUrl } from "../../src/clients/site-url.js";

const ESCRIBE = "https://pub-yorbalinda.escribemeetings.com";
const DESTINY = "https://public.destinyhosted.com";

describe("resolveSiteUrl", () => {
  it.each([
    [ESCRIBE, "/FileStream.ashx?DocumentId=23061", `${ESCRIBE}/FileStream.ashx?DocumentId=23061`],
    [ESCRIBE, "./Players/ISIStandAlonePlayer.aspx?Id=ed34223a", `${ESCRIBE}/Players/ISIStandAlonePlayer.aspx?Id=ed34223a`],
    [DESTINY, "/agenda_publish.cfm?id=29773&mt=CCREG&dsp=ag&seq=381", `${DESTINY}/agenda_publish.cfm?id=29773&mt=CCREG&dsp=ag&seq=381`],
    [
      DESTINY,
      "/cypredocs/2026/CCREG/20260922_382/3115_Quarterly%20Report%20Q4.pdf",
      `${DESTINY}/cypredocs/2026/CCREG/20260922_382/3115_Quarterly%20Report%20Q4.pdf`,
    ],
  ])("starts at the root %s for %s", (root, href, url) => {
    expect(resolveSiteUrl(root, href)).toBe(url);
  });

  it("leaves a link that names its own host there", () => {
    expect(resolveSiteUrl(DESTINY, "https://cypressca.new.swagit.com/videos/401956")).toBe(
      "https://cypressca.new.swagit.com/videos/401956",
    );
  });
});
