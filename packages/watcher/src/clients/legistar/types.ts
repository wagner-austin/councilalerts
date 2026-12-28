export const LEGISTAR_BASE_URL: string = "https://webapi.legistar.com";

export interface LegistarEvent {
  readonly eventId: number;
  readonly bodyId: number;
  readonly bodyName: string;

  readonly eventDate: string;

  readonly eventTime: string | null;

  readonly eventLocation: string | null;
  readonly agendaFile: string | null;
  readonly minutesFile: string | null;

  readonly media: string | null;

  readonly inSiteUrl: string;

  readonly comment: string | null;

  readonly agendaStatusName: string | null;

  readonly agendaLastPublishedUtc: string | null;
}

export interface LegistarEventDocuments {

  readonly agendaFile: string | null;

  readonly inSiteMinutesFile: string | null;

  readonly page: LegistarInSitePage;
}

export interface LegistarMeetingFile {

  readonly label: string;

  readonly url: string;
}

export interface LegistarInSitePage {

  readonly meetingFiles: readonly LegistarMeetingFile[];

  readonly itemFileNumbers: readonly string[];
}

export interface LegistarEventItem {
  readonly eventItemId: number;
  readonly agendaSequence: number | null;

  readonly minutesSequence: number | null;
  readonly agendaNumber: string | null;
  readonly title: string | null;
  readonly matterId: number | null;

  readonly matterFile: string | null;
  readonly passed: boolean | null;

  readonly actionName: string | null;
}

export interface LegistarMatter {
  readonly matterId: number;
  readonly bodyId: number;

  readonly file: string | null;
  readonly title: string | null;
  readonly typeName: string | null;

  readonly introDate: string | null;
}

export interface LegistarMatterAttachment {
  readonly attachmentId: number;
  readonly name: string;
  readonly hyperlink: string;

  readonly isHyperlink: boolean;
}

export interface LegistarMatterVersion {

  readonly key: string;

  readonly value: string;
}

export interface LegistarMatterText {
  readonly textId: number;

  readonly plain: string | null;

  readonly rtf: string | null;
}
