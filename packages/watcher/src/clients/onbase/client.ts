import type { MeetingPlatform, MeetingPlatformClient } from "@councilalerts/shared";

import type { OnBaseAdvancedSearchHit, OnBaseAdvancedSearchParams } from "./advanced.js";
import type {
  OnBaseAgendaItemDetailFound,
  OnBaseAgendaItemDetailNotFound,
  OnBaseGetAgendaItemDetailParams,
} from "./agenda-item.js";
import type { OnBaseGetAgendaHtmlParams } from "./agenda-html.js";
import type { OnBaseAgendaPacket, OnBaseAgendaPacketParams } from "./download.js";
import type { OnBaseSearchParams } from "./search.js";
import type { OnBaseSearchPageMeeting } from "./search-page.js";
import type { OnBaseMeetingRowPage } from "./search-rows.js";

export interface OnBaseClient extends MeetingPlatformClient {
  readonly platform: MeetingPlatform.Onbase;

  readonly getAgendaHtml: (
    params: OnBaseGetAgendaHtmlParams,
  ) => Promise<string>;

  readonly getAgendaItemDetail: (
    params: OnBaseGetAgendaItemDetailParams,
  ) => Promise<OnBaseAgendaItemDetailFound | OnBaseAgendaItemDetailNotFound>;

  readonly getAgendaPacket: (params: OnBaseAgendaPacketParams) => Promise<OnBaseAgendaPacket | null>;

  readonly getSearchPageMeetings: (
    instanceCode: string,
  ) => Promise<readonly OnBaseSearchPageMeeting[]>;

  readonly searchMeetingRows: (
    instanceCode: string,
    params: OnBaseSearchParams,
  ) => Promise<OnBaseMeetingRowPage>;

  readonly advancedSearch: (
    params: OnBaseAdvancedSearchParams,
  ) => Promise<readonly OnBaseAdvancedSearchHit[]>;
}
