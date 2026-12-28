import type { MeetingType, ParsedAgendaItem, ParsedAttachment } from "@councilalerts/civic-sources";

export interface ResolvedAgenda {
  readonly items: readonly ParsedAgendaItem[];
  readonly extractableAgendaUrl: string | null;

  readonly documents: readonly ParsedAttachment[] | null;

  readonly unplacedTitles: readonly string[];

  readonly notice: MeetingType | null;

  readonly sitting: MeetingType | null;

  readonly presentation: boolean;
}
