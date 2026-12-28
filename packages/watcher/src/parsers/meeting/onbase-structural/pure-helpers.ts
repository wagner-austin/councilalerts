export interface OnBaseMeetingRaw {
  readonly meetingId: number;
  readonly agendaViewUrl: string | null;
  readonly agendaDownloadUrl: string | null;
  readonly agendaFilename: string | null;
  readonly minutesDownloadUrl: string | null;
  readonly meetingName: string;
  readonly meetingDate: string;

  readonly meetingTypeName: string | null;
}
