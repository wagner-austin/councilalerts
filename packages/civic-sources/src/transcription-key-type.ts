import {
  isMember,
  SOURCE_TYPE_DESCRIPTORS,
  SourceType,
  type PlatformKeyType,
} from "@councilalerts/shared";

import {
  decodeLaserficheLayout,
  laserficheMeetingKeyType,
} from "./clients/laserfiche-portal/layout.js";

export interface TranscriptionSource {

  readonly sourceType: string;

  readonly sourceConfig: Readonly<Record<string, unknown>>;
}

export function transcriptionKeyType(source: TranscriptionSource): PlatformKeyType | null {
  if (!isMember(source.sourceType, SourceType)) return null;
  const declared = SOURCE_TYPE_DESCRIPTORS[source.sourceType].transcriptionKey;
  if (declared === "from-layout") {
    return laserficheMeetingKeyType(decodeLaserficheLayout(source.sourceConfig));
  }
  return declared;
}

export function requireTranscriptionKeyType(source: TranscriptionSource): PlatformKeyType {
  const keyType = transcriptionKeyType(source);
  if (keyType === null) {
    throw new Error(
      `TRANSCRIBE_SOURCE_UNKEYED: source type '${source.sourceType}' lists neither meetings nor recordings, so a ` +
        `transcript it sent could not be filed on a meeting; declare its key types in SOURCE_TYPE_DESCRIPTORS ` +
        `(@councilalerts/shared platform-descriptors) or remove its transcription actions`,
    );
  }
  return keyType;
}
