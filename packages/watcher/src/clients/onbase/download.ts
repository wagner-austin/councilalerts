export enum OnBaseDocumentType {
  Agenda = 1,
  Minutes = 2,
}

export const ONBASE_AGENDA_PACKET_DOCUMENT_TYPE = 5;

export interface OnBaseAgendaPacketParams {

  readonly meetingId: number;

  readonly instanceCode: string;
}

export interface OnBaseAgendaPacket {

  readonly url: string;

  readonly bytes: Uint8Array;
}
