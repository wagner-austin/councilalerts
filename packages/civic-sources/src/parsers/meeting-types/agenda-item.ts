import type { ParsedAttachment } from "./attachment.js";

export interface ParsedAgendaItem {
  readonly number: string;
  readonly title: string;
  readonly section: string | null;
  readonly action: string | null;
  readonly description: string | null;
  readonly attachments: readonly ParsedAttachment[];
}
