import type { HttpClient } from "@councilalerts/shared";
import {
  requireArrayOf,
  requireMember,
  requireNullableString,
  requireNumber,
  requireRecord,
  requireString,
} from "@councilalerts/shared";
import { jobServiceHeaders, requireJobServiceOk } from "./job-service.js";

export enum VideoAudioStatus {
  Running = "running",
  Completed = "completed",
  Failed = "failed",
}

export interface SpeechLine {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface VideoSpeech {
  readonly url: string;
  readonly title: string;
  readonly uploader: string | null;
  readonly durationSeconds: number;
  readonly language: string;
  readonly model: string;
  readonly segments: readonly SpeechLine[];
}

export interface VideoAudioJob {
  readonly status: VideoAudioStatus;
  readonly url: string;
  readonly transcript: VideoSpeech | null;
  readonly error: string | null;
}

export interface VideoAudioParams {
  readonly url: string;
  readonly language: string;
}

interface TranscriberVideoAudioClient {
  readonly transcribeVideoAudio: (params: VideoAudioParams) => Promise<VideoAudioJob>;
}

function decodeSpeechLine(raw: unknown, field: string): SpeechLine {
  const row = requireRecord(raw, field);
  return Object.freeze({
    start: requireNumber(row["start"], `${field}.start`),
    end: requireNumber(row["end"], `${field}.end`),
    text: requireString(row["text"], `${field}.text`),
  });
}

function decodeVideoSpeech(raw: unknown): VideoSpeech {
  const row = requireRecord(raw, "VideoSpeech");
  return Object.freeze({
    url: requireString(row["url"], "url"),
    title: requireString(row["title"], "title"),
    uploader: requireNullableString(row["uploader"], "uploader"),
    durationSeconds: requireNumber(row["duration_seconds"], "duration_seconds"),
    language: requireString(row["language"], "language"),
    model: requireString(row["model"], "model"),
    segments: Object.freeze(requireArrayOf(row["segments"], "segments", decodeSpeechLine)),
  });
}

export function decodeVideoAudioJob(raw: unknown): VideoAudioJob {
  const row = requireRecord(raw, "VideoAudioJob");
  const status = requireMember(row["status"], "status", VideoAudioStatus);
  const transcript = row["transcript"] === null ? null : decodeVideoSpeech(row["transcript"]);
  const error = requireNullableString(row["error"], "error");
  if (
    (status === VideoAudioStatus.Completed) !== (transcript !== null) ||
    (status === VideoAudioStatus.Failed) !== (error !== null)
  ) {
    throw new Error("VIDEO_RESPONSE_INVALID: status, transcript and error disagree");
  }
  return Object.freeze({ status, url: requireString(row["url"], "url"), transcript, error });
}

export function createRealTranscriberVideoAudioClient(
  baseUrl: string,
  apiKey: string,
  client: HttpClient,
): TranscriberVideoAudioClient {
  const headers = jobServiceHeaders(apiKey);
  return {
    transcribeVideoAudio: async (params): Promise<VideoAudioJob> => {
      const url = new URL("/video-transcriptions", baseUrl);
      url.searchParams.set("url", params.url);
      url.searchParams.set("language", params.language);
      const response = await client.post(url.toString(), { headers, body: "" });
      const parsed: unknown = JSON.parse(requireJobServiceOk(response, "transcriber-api POST /video-transcriptions").body);
      return decodeVideoAudioJob(parsed);
    },
  };
}
