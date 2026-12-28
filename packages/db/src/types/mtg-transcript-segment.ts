import { requireMember, requireNumber, requireString } from "@councilalerts/shared";

export interface RawMtgTranscriptSegmentRow {
  readonly id: unknown;
  readonly meeting_id: unknown;
  readonly start_time: unknown;
  readonly end_time: unknown;
  readonly text: unknown;
  readonly source: unknown;
}

export enum MtgTranscriptSegmentSource {
  Whisper = "whisper",
  ZoomNative = "zoom-native",
}

export interface MtgTranscriptSegment {
  readonly id: number;
  readonly meetingId: number;
  readonly startTime: number;
  readonly endTime: number;
  readonly text: string;
  readonly source: MtgTranscriptSegmentSource;
}

export function decodeMtgTranscriptSegment(
  row: RawMtgTranscriptSegmentRow,
): MtgTranscriptSegment {
  return {
    id: requireNumber(row.id, "mtg_transcript_segments.id"),
    meetingId: requireNumber(
      row.meeting_id,
      "mtg_transcript_segments.meeting_id",
    ),
    startTime: requireNumber(
      row.start_time,
      "mtg_transcript_segments.start_time",
    ),
    endTime: requireNumber(row.end_time, "mtg_transcript_segments.end_time"),
    text: requireString(row.text, "mtg_transcript_segments.text"),
    source: requireMember(row.source, "mtg_transcript_segments.source", MtgTranscriptSegmentSource),
  };
}
