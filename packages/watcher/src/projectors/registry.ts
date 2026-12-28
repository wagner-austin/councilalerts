import type { ParsedMeeting, TranscriptionSource } from "@councilalerts/civic-sources";
import type {
  ParsedItem,
} from "../parsers/registry.js";
import {
  projectMeetingsForExtractPdf,
} from "./extract-pdf.js";
import {
  projectMeetingsForTranscribeMeeting,
} from "./transcribe.js";

export interface MeetingsToItemsProjector {
  (
    meetings: readonly ParsedMeeting[],
    actionConfig: Readonly<Record<string, unknown>>,
    source: TranscriptionSource,
  ): readonly ParsedItem[];
}

const _projectors: ReadonlyMap<string, MeetingsToItemsProjector> = new Map<
  string,
  MeetingsToItemsProjector
>([
  ["extract_pdf", projectMeetingsForExtractPdf],
  ["transcribe_meeting", projectMeetingsForTranscribeMeeting],
]);

export function getMeetingsToItemsProjector(
  actionType: string,
): MeetingsToItemsProjector {
  const projector = _projectors.get(actionType);
  if (projector === undefined) {
    throw new Error(
      `No meetings→items projector registered for action type "${actionType}". Items-kind actions that need to dispatch from a meetings-kind parser must have a corresponding projector in watcher/src/projectors.ts.`,
    );
  }
  return projector;
}

export function listRegisteredProjectors(): readonly string[] {
  return Object.freeze(Array.from(_projectors.keys()));
}
