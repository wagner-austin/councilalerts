import { describe, expect, it } from "vitest";

import {
  buildClipOnlyAgendaViewerUrl,
  buildClipPlayerUrl,
  buildMediaPlayerUrl,
  buildGeneratedAgendaViewerUrl,
  buildGranicusHost,
  buildPlayerClipUrl,
  buildViewPublisherUrl,
  normalizeGranicusUrl,
} from "../../../src/clients/granicus/urls.js";

describe("granicus-client — host helpers", () => {
  it("buildGranicusHost composes per-tenant origin", () => {
    expect(buildGranicusHost("irvine")).toBe("https://irvine.granicus.com");
  });

  it("buildGranicusHost respects the per-tenant subdomain (ocsd case)", () => {

    expect(buildGranicusHost("ocsd")).toBe("https://ocsd.granicus.com");
  });

});

describe("granicus-client — buildViewPublisherUrl", () => {
  it("produces the captured ViewPublisher.php URL shape for Irvine council", () => {
    expect(
      buildViewPublisherUrl(buildGranicusHost("irvine"), 68),
    ).toBe("https://irvine.granicus.com/ViewPublisher.php?view_id=68");
  });

  it("threads the per-tenant host into the URL (not the path)", () => {
    expect(buildViewPublisherUrl(buildGranicusHost("ocsd"), 5)).toBe(
      "https://ocsd.granicus.com/ViewPublisher.php?view_id=5",
    );
  });

  it("emits the view_id as a decimal integer", () => {
    expect(buildViewPublisherUrl(buildGranicusHost("irvine"), 86)).toBe(
      "https://irvine.granicus.com/ViewPublisher.php?view_id=86",
    );
  });

  it("supports an arbitrary baseUrl (stub-server localhost case)", () => {

    expect(buildViewPublisherUrl("http://127.0.0.1:54321", 68)).toBe(
      "http://127.0.0.1:54321/ViewPublisher.php?view_id=68",
    );
  });
});

describe("granicus-client — buildGeneratedAgendaViewerUrl", () => {
  it("populates both view_id AND event_id (load-bearing per docstring)", () => {
    expect(
      buildGeneratedAgendaViewerUrl(buildGranicusHost("irvine"), "2848", 68),
    ).toBe(
      "https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=2848",
    );
  });

  it("threads the per-tenant host (ocsd) without leaking 'irvine'", () => {
    const url = buildGeneratedAgendaViewerUrl(
      buildGranicusHost("ocsd"),
      "9001",
      5,
    );
    expect(url).toBe(
      "https://ocsd.granicus.com/GeneratedAgendaViewer.php?view_id=5&event_id=9001",
    );
    expect(url).not.toContain("irvine");
  });

  it("preserves event_id as-is (no numeric coercion — Granicus event ids may be UUIDs in legacy capture paths)", () => {
    expect(
      buildGeneratedAgendaViewerUrl(
        buildGranicusHost("irvine"),
        "abc-123-def",
        68,
      ),
    ).toBe(
      "https://irvine.granicus.com/GeneratedAgendaViewer.php?view_id=68&event_id=abc-123-def",
    );
  });
});

describe("granicus-client — buildClipOnlyAgendaViewerUrl", () => {
  it("composes AgendaViewer.php with view_id + clip_id", () => {
    expect(
      buildClipOnlyAgendaViewerUrl(buildGranicusHost("irvine"), "7359", 68),
    ).toBe(
      "https://irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=7359",
    );
  });

  it("respects per-tenant host on the clip-only shape", () => {
    expect(
      buildClipOnlyAgendaViewerUrl(buildGranicusHost("ocsd"), "1234", 5),
    ).toBe("https://ocsd.granicus.com/AgendaViewer.php?view_id=5&clip_id=1234");
  });
});

describe("granicus-client — buildClipPlayerUrl", () => {
  it("returns null when clipId is null", () => {

    expect(buildClipPlayerUrl(null, 68, "irvine")).toBe(null);
  });

  it("composes the player URL when clipId is present", () => {
    expect(buildClipPlayerUrl("7359", 68, "irvine")).toBe(
      "https://irvine.granicus.com/player/clip/7359?view_id=68",
    );
  });

  it("threads the subdomain on the present-clip branch", () => {
    expect(buildClipPlayerUrl("100", 5, "ocsd")).toBe(
      "https://ocsd.granicus.com/player/clip/100?view_id=5",
    );
  });
});

describe("granicus-client — buildMediaPlayerUrl", () => {
  it("names the view and the clip on the host's player page", () => {
    expect(buildMediaPlayerUrl("https://irvine.granicus.com", 68, "7399")).toBe(
      "https://irvine.granicus.com/MediaPlayer.php?view_id=68&clip_id=7399",
    );
  });
});

describe("granicus-client — buildPlayerClipUrl", () => {
  it("composes the player of a clip linked with no view", () => {
    expect(buildPlayerClipUrl("https://fountainvalley.granicus.com", "333")).toBe(
      "https://fountainvalley.granicus.com/player/clip/333",
    );
  });
});

describe("granicus-client — normalizeGranicusUrl", () => {
  it("prepends https: on protocol-relative URLs and leaves the embedded host intact", () => {

    expect(
      normalizeGranicusUrl(
        "//ocsd.granicus.com/MetaViewer.php?event_id=1",
        "https://irvine.granicus.com",
      ),
    ).toBe("https://ocsd.granicus.com/MetaViewer.php?event_id=1");
  });

  it("absolutises root-relative URLs against the supplied per-tenant subdomain", () => {
    expect(
      normalizeGranicusUrl("/MetaViewer.php?event_id=1", "https://irvine.granicus.com"),
    ).toBe("https://irvine.granicus.com/MetaViewer.php?event_id=1");
  });

  it("absolutises root-relative URLs against ocsd when ocsd is the binding (PM-67 regression guard)", () => {
    expect(
      normalizeGranicusUrl("/MetaViewer.php?event_id=1", "https://ocsd.granicus.com"),
    ).toBe("https://ocsd.granicus.com/MetaViewer.php?event_id=1");
  });

  it("returns already-absolute URLs unchanged", () => {
    const url =
      "https://archive-video.granicus.com/irvine/clip_7359.mp4";
    expect(normalizeGranicusUrl(url, "https://irvine.granicus.com")).toBe(url);
  });

  it("returns non-Granicus relative URLs (no leading '/' or '//') unchanged — out of scope", () => {

    expect(normalizeGranicusUrl("javascript:void(0)", "https://irvine.granicus.com")).toBe(
      "javascript:void(0)",
    );
  });
});
