import { requireString } from "@councilalerts/shared";

const MEMBER = /^[a-z][a-z0-9_]*:./s;

export interface ListedRecording {

  readonly member: string;

  readonly recording: string;
}

interface EncodedListedRecording {
  readonly member: string;
  readonly recording: string;
}

export function listedRecording(recording: string | null, member: string): ListedRecording | null {
  return recording === null || recording === "" ? null : Object.freeze({ member, recording });
}

interface RecordedRunColumns {

  readonly members: readonly string[] | null;

  readonly recordings: string | null;
}

export function recordedRunColumns(recordings: readonly ListedRecording[] | null): RecordedRunColumns {
  if (recordings === null) return Object.freeze({ members: null, recordings: null });
  return Object.freeze({

    members: Object.freeze([...new Set(recordings.map((listed) => listed.member))].sort()),
    recordings: JSON.stringify(recordings.map(encodeListedRecording)),
  });
}

export function encodeListedRecording(listed: ListedRecording): EncodedListedRecording {
  return Object.freeze({ member: listed.member, recording: listed.recording });
}

export function decodeListedRecording(raw: Readonly<Record<string, unknown>>, field: string): ListedRecording {
  const member = requireString(raw["member"], `${field}.member`);
  if (!MEMBER.test(member)) {
    throw new Error(`${field}.member must be written key_type:key_value, got ${JSON.stringify(member)}`);
  }
  const recording = requireString(raw["recording"], `${field}.recording`);
  if (recording === "") {
    throw new Error(`${field}.recording must be a non-empty string: a listing shows no empty recording`);
  }
  return Object.freeze({ member, recording });
}
