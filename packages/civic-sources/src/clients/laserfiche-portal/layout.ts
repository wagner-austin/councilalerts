import { PlatformKeyType } from "@councilalerts/shared";
import { z } from "zod";

export enum LaserficheLayout {

  DatedDocuments = "dated-documents",

  MeetingFolders = "meeting-folders",
}

const _MEETING_KEY_TYPES: Readonly<Record<LaserficheLayout, PlatformKeyType>> = Object.freeze({
  [LaserficheLayout.DatedDocuments]: PlatformKeyType.LaserfichePortalMeeting,
  [LaserficheLayout.MeetingFolders]: PlatformKeyType.LaserficheMeetingFolder,
});

const LaserficheLayoutFieldSchema = z.object({
  laserficheLayout: z.string(),
});

export function laserficheMeetingKeyType(layout: LaserficheLayout): PlatformKeyType {
  return _MEETING_KEY_TYPES[layout];
}

export function decodeLaserficheLayout(sourceConfig: Readonly<Record<string, unknown>>): LaserficheLayout {
  const parsed = LaserficheLayoutFieldSchema.safeParse(sourceConfig);
  if (!parsed.success) {
    throw new Error("sourceConfig.laserficheLayout: must be a string");
  }
  const layout = parsed.data.laserficheLayout;
  if (layout === LaserficheLayout.DatedDocuments || layout === LaserficheLayout.MeetingFolders) {
    return layout;
  }
  throw new Error(
    `LASERFICHE_LAYOUT_UNKNOWN: sourceConfig.laserficheLayout is "${layout}"; the layouts are "dated-documents" and "meeting-folders"`,
  );
}
