import { describe, expect, it } from "vitest";
import { reflowSnippet } from "../../src/public-search-types/snippet-reflow.js";

describe("reflowSnippet", () => {
  it("joins a printer's wraps with spaces, a CRLF and its trailing blanks included", () => {
    expect(
      reflowSnippet("Operating and Capital <<Budget>> which is presented to City \r\nCouncil for adoption in June. \r\nA summarized timeline"),
    ).toBe("Operating and Capital <<Budget>> which is presented to City Council for adoption in June. A summarized timeline");
  });

  it("rejoins a word hyphenated across a line, and only a lower-case one", () => {
    expect(reflowSnippet("every eight vears for cer-\ntification by the State")).toBe(
      "every eight vears for certification by the State",
    );

    expect(reflowSnippet("the Mixed-\nUse Overlay")).toBe("the Mixed- Use Overlay");
    expect(reflowSnippet("units in 2021-\n2029")).toBe("units in 2021- 2029");
  });

  it("keeps a blank line between paragraphs as one, however it was spaced", () => {
    expect(reflowSnippet("first paragraph\nwrapped\n \n\n second paragraph")).toBe(
      "first paragraph wrapped\n\nsecond paragraph",
    );
  });

  it("drops a blank opening and closing rather than keeping an empty paragraph", () => {
    expect(reflowSnippet("\n\nHousing Element\n\n")).toBe("Housing Element");
  });

  it("keeps a transcript's timestamps on their own lines", () => {
    expect(
      reflowSnippet("must include a site inventory.\n[00:40:58] The housing element is not an approval"),
    ).toBe("must include a site inventory.\n[00:40:58] The housing element is not an approval");
    expect(reflowSnippet("said so.\n[1:02] Next")).toBe("said so.\n[1:02] Next");
  });

  it("keeps a synthesized agenda's Label: lines, which pre-wrap was kept for", () => {
    expect(
      reflowSnippet("PLANNING COMMISSION\n\nDate: 2026-07-02\nType: Canceled\nAgenda: https://example.com/a.pdf"),
    ).toBe("PLANNING COMMISSION\n\nDate: 2026-07-02\nType: Canceled\nAgenda: https://example.com/a.pdf");
  });

  it("keeps list items and an all-capital heading on their own lines", () => {
    expect(reflowSnippet("Tightens timelines:\nLimits continuances to 60 days,\n- Requires a ruling\n2) Bars refiling")).toBe(
      "Tightens timelines: Limits continuances to 60 days,\n- Requires a ruling\n2) Bars refiling",
    );
    expect(reflowSnippet("as required by State law.\nANALYSIS\nBackground\nThe adopted")).toBe(
      "as required by State law.\nANALYSIS\nBackground The adopted",
    );
  });

  it("joins a line opening with a word and a colon past thirty letters as prose", () => {
    expect(reflowSnippet("the\nResolutionsAndOrdinancesAdoptedLast: x")).toBe("the ResolutionsAndOrdinancesAdoptedLast: x");
  });

  it("reads a run of tabs and spaces as one space, as a contents page's tab stops", () => {
    expect(reflowSnippet("<<Water>> <<Rates>>\t44 4.1\t<<Rate>> Design  Methodology\t\t44")).toBe(
      "<<Water>> <<Rates>> 44 4.1 <<Rate>> Design Methodology 44",
    );
  });

  it("does not take a line of digits for a heading", () => {
    expect(reflowSnippet("page\n12\nnext")).toBe("page 12 next");
  });
});
