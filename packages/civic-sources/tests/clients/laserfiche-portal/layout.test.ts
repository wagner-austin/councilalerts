import { describe, expect, it } from "vitest";

import {
  decodeLaserficheLayout,
  LaserficheLayout,
  laserficheMeetingKeyType,
} from "../../../src/clients/laserfiche-portal/layout.js";

describe("decodeLaserficheLayout", () => {
  it("reads each layout a config names, and nothing else of the config", () => {
    expect([{ laserficheLayout: "dated-documents" }, { laserficheLayout: "meeting-folders" }].map(decodeLaserficheLayout)).toEqual([
      LaserficheLayout.DatedDocuments,
      LaserficheLayout.MeetingFolders,
    ]);
  });

  it("refuses a config naming no layout, or one it does not read, by name", () => {
    expect(() => decodeLaserficheLayout({})).toThrow("laserficheLayout");
    expect(() => decodeLaserficheLayout({ laserficheLayout: "by-year" })).toThrow(
      new Error('LASERFICHE_LAYOUT_UNKNOWN: sourceConfig.laserficheLayout is "by-year"; the layouts are "dated-documents" and "meeting-folders"'),
    );
  });
});

describe("laserficheMeetingKeyType", () => {
  it("keys a dated-documents meeting by its date and kind, a meeting-folders meeting by its folder", () => {

    expect([LaserficheLayout.DatedDocuments, LaserficheLayout.MeetingFolders].map(laserficheMeetingKeyType)).toEqual([
      "laserfiche_portal_meeting",
      "laserfiche_meeting_folder",
    ]);
  });
});
