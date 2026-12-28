import { describe, expect, it } from "vitest";

import { isYouTubeRecordingUrl } from "../../src/clients/recording-url.js";

describe("isYouTubeRecordingUrl", () => {
  it("accepts each recording form the sites link", () => {
    expect(
      [
        "https://www.youtube.com/watch?v=SU6ky6OL4es",
        "https://www.youtube.com/live/DQumS29STn0?si=7Hm9u0xlkCvJUtP6",
        "https://youtu.be/0ZdqMCBfHIg?si=Fo8GgbAJTXdkCyBf",
      ].map(isYouTubeRecordingUrl),
    ).toEqual([true, true, true]);
  });

  it("refuses a channel page and a document", () => {
    expect(
      ["https://www.youtube.com/@cityoflagunawoods", "https://www.lagunawoods.gov/documents/CCA%2012-10-14A.pdf"].map(
        isYouTubeRecordingUrl,
      ),
    ).toEqual([false, false]);
  });
});
