export const PROVOX_BASE_URL: string = "https://agendasuite.org";

export const MEETING_ID_HREF_REGEX: RegExp =
  /\/iip\/[a-z0-9-]+\/meeting\/(?:details|Details)\/(\d+)/i;

export const US_DATE_REGEX: RegExp = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;

export const MEETING_NAME_MAX_LENGTH: number = 100;

export const DEFAULT_ROLE_ARIA_LABEL: string = "Agenda item document";

export const AGENDA_ITEM_ID_HREF_REGEX: RegExp =
  /\/iip\/[a-z0-9-]+\/agendaitem\/details\/(\d+)/i;

export const ARCHIVED_MEETING_HEADER: string = "ARCHIVED MEETING";

export const CANCELLED_INFO_LINE: string = "CANCELLED";
