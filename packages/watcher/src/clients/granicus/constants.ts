import type { ParsedAttachment } from "@councilalerts/civic-sources";

export const ITEM_NUMBER_PATTERN: RegExp = /^(\d+(?:\.\d+)?)[.)]?$/;

export const ACTION_PATTERN: RegExp =
  /^(Adopt|Approve|Consider|Receive and [Ff]ile|Direct|Authorize|Accept)\b/;

export const NUMBERING_PREFIX: RegExp = /^\d+\)\s*/;

export const DATE_PATTERN: RegExp =
  /(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{4})/;

export const NUMERIC_DATE_PATTERN: RegExp = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/;

export const NAMED_ISO_DATE_PATTERN: RegExp = /\b(\d{4})-(\d{2})-(\d{2})\b/;

export const NAMED_ISO_DATE_TIME_PATTERN: RegExp =
  /\bon\s+\d{4}-\d{2}-\d{2}\s+(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)/i;

export const CLIP_ID_PATTERN: RegExp = /clip_id=([\w-]+)/;

export const EVENT_ID_PATTERN: RegExp = /event_id=([\w-]+)/;

export const GRANICUS_PLACEHOLDER_EVENT_ID: string = "99999";

export const MEETING_NAME_MAX_LENGTH: number = 500;

export const BLOCKQUOTE_ITEM_PATTERN: RegExp = /^\s*(\d+)[.)]\s+(.+)$/;

export const GRANICUS_ATTACHMENT_URL: RegExp =
  /^https?:\/\/(?:d2kbkoa27fdvtw\.cloudfront\.net|granicus_production_attachments\.s3\.amazonaws\.com)\//i;

export const NO_AGENDA_DOCUMENTS: readonly ParsedAttachment[] = Object.freeze([]);

export const NO_UNPLACED_TITLES: readonly string[] = Object.freeze([]);
