import { describe, expect, it } from "vitest";
import { createRealHttpClient, MeetingPlatform } from "@councilalerts/shared";

import { mediaResolverBindingForUrl } from "../../src/clients/media-resolver-binding.js";
import { MEDIA_RESOLVER_FACTORIES } from "../../src/clients/platform-media-resolver.js";

describe("mediaResolverBindingForUrl", () => {
  it.each([

    ["http://fountainvalley.granicus.com/MediaPlayer.php?clip_id=333", "fountainvalley"],

    ["https://lagunabeachcity.granicus.com/player/clip/1111?view_id=3", "lagunabeachcity"],

    ["https://westminsterca.granicus.com/player/clip/509?view_id=2", "westminsterca"],

    ["https://archive-video.granicus.com/fountainvalley/fountainvalley_0715d3f6-6dde-4b2a-90db-3cc6a5c2924e.mp4", "fountainvalley"],

    ["https://fullerton.legistar.com/Video.aspx?Mode=Granicus&ID1=1848&Mode2=Video", "fullerton"],
    ["https://cityoforange.legistar.com/Video.aspx?Mode=Granicus&ID1=1052&Mode2=Video", "cityoforange"],
  ])("binds the Granicus player or archive URL %s to its tenant", (url, tenant) => {
    expect(mediaResolverBindingForUrl(url)).toEqual({
      platform: MeetingPlatform.Granicus,
      baseUrl: `https://${tenant}.granicus.com`,
      city: tenant,
    });
  });

  it("binds Yorba Linda's eScribe player to its tenant's site", () => {
    expect(
      mediaResolverBindingForUrl(
        "https://pub-yorbalinda.escribemeetings.com/Players/ISIStandAlonePlayer.aspx?Id=00afcbc7-7790-7110-0956-831746b76b10",
      ),
    ).toEqual({ platform: MeetingPlatform.Escribe, baseUrl: "https://pub-yorbalinda.escribemeetings.com", city: "yorbalinda" });
  });

  it.each([
    "https://youtube.com/watch?v=0kBfHan_HAs",
    "https://youtu.be/1NtiuQ26MDk",
    "http://lahabraca.new.swagit.com/videos/107199",
    "https://buenapark.cablecast.tv/vod/109-BPCC-091223B-v1/vod.m3u8",
    "https://cpmedia.azureedge.net/lagunahillsca/0000016d-1194-45f0-afb5-fc031d569a7e.mp4",
    "https://vimeo.com/542837448",
    "https://us06web.zoom.us/rec/share/AbCdEf123",

    "https://lagunabeachcity.granicus.com/MetaViewer.php?view_id=3&clip_id=1111&meta_id=1",
    "https://pub-yorbalinda.escribemeetings.com/Meeting.aspx?Id=00afcbc7-7790-7110-0956-831746b76b10",
  ])("binds %s to no resolver, so it reaches the downloader as it is", (url) => {
    expect(mediaResolverBindingForUrl(url)).toBeNull();
  });

  it("names a platform whose factory builds a resolver of that platform and tenant", () => {
    const urls = [
      "http://fountainvalley.granicus.com/MediaPlayer.php?clip_id=333",
      "https://pub-yorbalinda.escribemeetings.com/Players/ISIStandAlonePlayer.aspx?Id=00afcbc7-7790-7110-0956-831746b76b10",
    ];
    for (const url of urls) {
      const binding = mediaResolverBindingForUrl(url);
      if (binding === null) throw new Error(`${url} bound to nothing`);
      const resolver = MEDIA_RESOLVER_FACTORIES[binding.platform](createRealHttpClient({ middleware: [] }), binding.baseUrl, binding.city);
      expect([resolver.platform, resolver.city]).toEqual([binding.platform, binding.city]);
    }
  });
});
