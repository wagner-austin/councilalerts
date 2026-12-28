import type {
  DownloadAccessHeaders,
  DownloadAccessOpen,
  PageSpan,
  ParsedMeeting,
} from "@councilalerts/civic-sources";
import type { SourceType } from "@councilalerts/shared";
import type { ParserContext, ProcessParserDeps } from "./context-types.js";

export type {
  ParserContext,
  ProcessParserDeps,
  ScheduledHorizon,
} from "./context-types.js";

export interface ParsedItem {

  readonly key: string;

  readonly title: string;

  readonly url: string;

  readonly publishedAt: string;

  readonly metadata: Readonly<Record<string, string>>;

  readonly downloadAccess: DownloadAccessOpen | DownloadAccessHeaders;

  readonly dedupKey?: string;

  readonly pages?: PageSpan;
}

export interface ItemsParserFn {
  (
    sourceConfig: Record<string, unknown>,
    ctx: ProcessParserDeps,
  ): Promise<readonly ParsedItem[]>;
}

export interface MeetingsParserFn {
  (
    sourceConfig: Record<string, unknown>,
    ctx: ParserContext,
  ): Promise<readonly ParsedMeeting[]>;
}

export interface RegisteredItemsParser {
  readonly kind: "items";
  readonly fn: ItemsParserFn;
}

export interface RegisteredMeetingsParser {
  readonly kind: "meetings";
  readonly fn: MeetingsParserFn;
}

const _parsers = new Map<
  SourceType,
  RegisteredItemsParser | RegisteredMeetingsParser
>();

export function registerParser(
  sourceType: SourceType,
  parser: RegisteredItemsParser | RegisteredMeetingsParser,
): void {
  _parsers.set(sourceType, parser);
}

export function getParser(
  sourceType: SourceType,
): RegisteredItemsParser | RegisteredMeetingsParser {
  const parser = _parsers.get(sourceType);
  if (parser === undefined) {
    throw new Error(`Unknown source type: ${sourceType}`);
  }
  return parser;
}

export function resetParserRegistry(): void {
  _parsers.clear();
}

export function listRegisteredParsers(): readonly SourceType[] {
  return Object.freeze(Array.from(_parsers.keys()));
}
