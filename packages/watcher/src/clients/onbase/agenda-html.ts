import type { OnBaseDocumentType } from "./download.js";

export interface OnBaseGetAgendaHtmlParams {

  readonly meetingId: number;

  readonly instanceCode: string;

  readonly doctype: OnBaseDocumentType;
}
