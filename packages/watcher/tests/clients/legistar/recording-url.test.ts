import { SeededRandom } from "@councilalerts/shared";
import { describe, expect, it } from "vitest";

import {
  buildEventRecordingUrl,
  parseEventRecordingUrl,
} from "../../../src/clients/legistar/recording-url.js";

const RUNS = 400;

describe("parseEventRecordingUrl", () => {
  it.each([
    ["https://costamesa.legistar.com/Video.aspx?Mode=Granicus&ID1=4460&Mode2=Video", "costamesa", "4460"],
    ["https://ocsd.legistar.com/Video.aspx?Mode=Granicus&ID1=1523&Mode2=Video", "ocsd", "1523"],

    [
      "https://san-clemente.legistar.com/Video.aspx?Mode=Granicus&ID1=289&ID2=69632&G=13F2F20F-0D07-45EB-86F7-9A85F7B5C222&Mode2=Video",
      "san-clemente",
      "289",
    ],
    ["http://westminsterca.legistar.com/Video.aspx?ID1=650&Mode=Granicus", "westminsterca", "650"],
  ])("reads %s as clip %s of tenant %s", (url, tenant, clip) => {
    expect(parseEventRecordingUrl(url)).toEqual({ granicusSubdomain: tenant, clipId: clip });
  });

  it.each([
    "https://fullerton.legistar.com/Video.aspx?Mode=Swagit&ID1=1848&Mode2=Video",
    "https://fullerton.legistar.com/Video.aspx?Mode=Granicus&Mode2=Video",
    "https://fullerton.legistar.com/Video.aspx?Mode=Granicus&ID1=&Mode2=Video",
    "https://fullerton.legistar.com/Video.aspx?Mode=Granicus&ID1=a%26b&Mode2=Video",
    "https://fullerton.legistar.com/MeetingDetail.aspx?Mode=Granicus&ID1=1848",
    "https://fullerton.legistar.com/Video.aspx/x?Mode=Granicus&ID1=1848",
    "https://fullerton.legistar.com.example.org/Video.aspx?Mode=Granicus&ID1=1848",
    "https://a.fullerton.legistar.com/Video.aspx?Mode=Granicus&ID1=1848",
    "https://fullerton.granicus.com/MediaPlayer.php?view_id=2&clip_id=1848",
    "Video.aspx?Mode=Granicus&ID1=1848",
  ])("reads %s as no Granicus clip", (url) => {
    expect(parseEventRecordingUrl(url)).toBeNull();
  });

  it("gives back the tenant and clip of every link the builder writes", () => {
    const random = new SeededRandom(1_124);
    const next = (bound: number): number => random.int(0, bound - 1);
    const subdomainAlphabet = "abcdefghijklmnopqrstuvwxyz0123456789-";
    const clipAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
    const draw = (alphabet: string, length: number): string =>
      Array.from({ length }, () => alphabet.charAt(next(alphabet.length))).join("");
    for (let run = 0; run < RUNS; run += 1) {
      const tenant = draw(subdomainAlphabet, 1 + next(20));
      const clip = draw(clipAlphabet, 1 + next(12));
      const url = buildEventRecordingUrl(`https://${tenant}.legistar.com/MeetingDetail.aspx?LEGID=${String(run)}`, clip);
      if (url === null) throw new Error(`no link built for clip ${clip}`);
      expect(parseEventRecordingUrl(url)).toEqual({ granicusSubdomain: tenant, clipId: clip });
    }
  });

  it("reads no clip from a link the builder writes for a media id that is no clip id", () => {
    for (const media of ["a&b", "12 34", "é1", "1/2"]) {
      const url = buildEventRecordingUrl("https://fullerton.legistar.com/MeetingDetail.aspx?LEGID=1", media);
      if (url === null) throw new Error(`no link built for media ${media}`);
      expect(parseEventRecordingUrl(url)).toBeNull();
    }
  });
});
