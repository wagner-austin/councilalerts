import type { ParsedAgendaItem } from "@councilalerts/civic-sources";
import type { MeetingPlatform, MeetingPlatformClient } from "@councilalerts/shared";
import type { MeetingListEntry } from "./meeting-list-walker.js";
import type { MinutesSplit } from "../../parsers/agenda-pdf/minutes-spans.js";
import type { ResolvedAgenda } from "./resolved-agenda.js";

export interface GranicusClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Granicus;

  readonly granicusSubdomain: string;

  readonly viewId: number;

  fetchMeetings(): Promise<readonly MeetingListEntry[]>;

  fetchAgendaItems(eventId: string): Promise<readonly ParsedAgendaItem[]>;

  fetchClipOnlyAgenda(agendaUrl: string): Promise<ResolvedAgenda>;

  resolveAgendaItems(
    eventId: string | null,
    agendaUrl: string | null,
  ): Promise<ResolvedAgenda>;

  resolveQuestysHostedAgenda(agendaUrl: string | null): Promise<ResolvedAgenda>;

  resolveOnBaseHostedAgenda(agendaUrl: string | null): Promise<ResolvedAgenda>;

  splitMinutesReport(url: string, dates: readonly string[]): Promise<MinutesSplit | null>;

  resolveEventIdFromClip(clipId: string): Promise<string>;

  agendaLanding(agendaUrl: string): Promise<string>;

  videoUrl(clipId: string | null): string | null;
}
