import type { MeetingPlatform, MeetingPlatformClient } from "@councilalerts/shared";
import type { MeetingListEntry } from "./meeting-list-walker.js";
import type { MeetingDetailFields } from "./meeting-detail-parser.js";
import type { ProvoxAgendaItemPage } from "./agenda-item-page-parser.js";
import type { PrintedAgenda } from "../../parsers/agenda-pdf/printed-notice.js";

export interface ProvoxClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.ProvoxIcompass;

  readonly fetchMeetingList: () => Promise<readonly MeetingListEntry[]>;

  readonly fetchMeetingYear: (
    year: number,
  ) => Promise<readonly MeetingListEntry[]>;

  readonly fetchMeetingDetail: (
    meetingId: string,
  ) => Promise<MeetingDetailFields>;

  readonly fetchAgendaItem: (agendaItemId: string) => Promise<ProvoxAgendaItemPage>;

  readonly readAgendaFile: (agendaUrl: string) => Promise<PrintedAgenda>;
}
